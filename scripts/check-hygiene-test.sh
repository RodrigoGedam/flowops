#!/usr/bin/env bash
(
	set -euo pipefail
	# O resumo sai sempre; o código do bloco é o deste subshell: 0 só se tudo passar.
	trap 'if [ "$?" = 0 ]; then echo "autoteste: ok"; else echo "autoteste: FALHOU"; fi' EXIT
	script="$PWD/scripts/check-hygiene.sh"
	format_script="$PWD/scripts/format-check.sh"
	base="$(mktemp -d)"
	# Valores obviamente falsos, em duas partes para este documento não casar com os padrões.
	fake='ghp_''FAKEFAKEFAKEFAKEFAKEFAKE'
	mail='pessoa@''dominio-ficticio.com'
	failed=0

	# Um repositório novo por cenário, para um achado não encobrir o seguinte.
	new_repo() {
		mkdir "$base/$1"
		cd "$base/$1"
		git init -q -b main
		git config user.name 'Autoteste'
		git config user.email '79314470+RodrigoGedam@users.noreply.github.com'
		git config core.autocrlf false
		echo 'contato@example.com' > ok.txt
		git add ok.txt
	}

	# Uso: expect <código> <nome> <trecho esperado> <comando>. Falha se um valor falso sair.
	expect() {
		want="$1" name="$2" text="$3" got=0
		shift 3
		out="$("$@" 2>&1)" || got=$?
		case "$out" in *"$fake"* | *"$mail"* | *"PRIVATE KEY BLOCK-----"* | *"FAKEFAKEFAKEFAKEFAKEFAKE"*) got="$got, valor impresso" ;; esac
		case "$out" in *"$text"*) ;; *) got="$got, sem o achado esperado" ;; esac
		if [ "$got" = "$want" ]; then
			echo "ok: $name"
		else
			echo "FALHOU: $name (código $got)"
			failed=1
		fi
	}

	new_repo clean
	echo 'test: clean case' > .git/msg
	expect 0 'índice limpo' '' bash "$script" index
	expect 0 'identidade' '' bash "$script" identity
	expect 0 'mensagem limpa' '' bash "$script" message .git/msg
	git commit -q -F .git/msg
	expect 0 'histórico limpo' '' bash "$script" history

	new_repo secret-file
	echo "$fake" > bad.txt
	git add bad.txt
	expect 1 'segredo em arquivo' 'secret bad.txt' bash "$script" index

	new_repo secret-message
	printf 'test: fake secret\n\n%s\n' "$fake" > .git/msg
	expect 1 'segredo em mensagem preparada' 'secret .git/msg' bash "$script" message .git/msg
	git commit -q -F .git/msg
	expect 1 'segredo em mensagem no histórico' 'secret ' bash "$script" history

	# E-mail falso no nome do arquivo: o achado cita só o ID do objeto.
	new_repo sensitive-name
	echo 'clean content' > "$mail.txt"
	expect 1 'nome sensível fora do índice' 'email blob:' bash "$script" index
	git add "$mail.txt"
	expect 1 'nome sensível no índice' 'email blob:' bash "$script" index
	git commit -q -m 'test: sensitive name'
	git rm -q "$mail.txt"
	git commit -q -m 'test: remove it'
	expect 1 'nome sensível no histórico' 'email blob:' bash "$script" history

	new_repo env-example
	echo 'KEY=' > .env.example
	git add .env.example
	expect 0 '.env.example no índice' '' bash "$script" index
	git commit -q -m 'test: env example'
	expect 0 '.env.example no histórico' '' bash "$script" history

	new_repo env-files
	mkdir app
	echo 'KEY=' > .env
	echo 'KEY=' > app/.env.local
	git add -f .env app/.env.local
	expect 1 '.env no índice' 'forbidden-path .env' bash "$script" index
	expect 1 '.env.* no índice' 'forbidden-path app/.env.local' bash "$script" index
	git commit -q -m 'test: env files'
	git rm -q .env app/.env.local
	git commit -q -m 'test: remove env files'
	expect 1 '.env no histórico' 'forbidden-path .env' bash "$script" history
	expect 1 '.env.* no histórico' 'forbidden-path app/.env.local' bash "$script" history

	# Falha simulada: um grep que sempre quebra, antes do verdadeiro no PATH.
	new_repo tool-failure
	git commit -q -m 'test: base'
	mkdir "$base/stub"
	printf '#!/bin/sh\nexit 3\n' > "$base/stub/grep"
	chmod +x "$base/stub/grep"
	expect 2 'falha da ferramenta no índice' 'erro da ferramenta' env PATH="$base/stub:$PATH" bash "$script" index
	expect 2 'falha da ferramenta no histórico' 'erro da ferramenta' env PATH="$base/stub:$PATH" bash "$script" history

	new_repo author-name
	git config user.name "$mail"
	expect 1 'nome sensível na identidade' 'email GIT_AUTHOR_IDENT' bash "$script" identity
	git commit -q -m 'test: author name'
	expect 1 'nome sensível no histórico de autoria' 'email ' bash "$script" history

	new_repo encoding
	printf 'text\000data' > has-nul.txt
	printf '\377\376' > utf16.txt
	printf 'text\000data' > image.png
	echo '*.png binary' > .gitattributes
	git add .gitattributes has-nul.txt utf16.txt image.png
	expect 1 'NUL em texto' 'encoding has-nul.txt' bash "$script" index
	expect 1 'BOM UTF-16' 'encoding utf16.txt' bash "$script" index
	git rm -q --cached -f has-nul.txt utf16.txt
	expect 0 'NUL permitido em binário' '' bash "$script" index

	new_repo patterns
	printf '%s\n' '-----BEGIN PGP PRIVATE ''KEY BLOCK-----' > private.txt
	printf '%s\n' 'value=sk-''FAKEFAKEFAKEFAKEFAKEFAKE' > token.txt
	git add private.txt token.txt
	expect 1 'chave privada com BLOCK' 'secret private.txt' bash "$script" index
	expect 1 'prefixo de token delimitado' 'secret token.txt' bash "$script" index
	printf '%s\n' 'mask-''FAKEFAKEFAKEFAKEFAKEFAKE' > token.txt
	git add token.txt
	git rm -q --cached -f private.txt
	expect 0 'prefixo dentro de palavra' '' bash "$script" index

	new_repo nested-claude
	mkdir -p app/.claude/skills
	echo '{}' > app/.claude/settings.local.json
	echo 'skill' > app/.claude/skills/SKILL.md
	git add -f -- app/.claude/settings.local.json app/.claude/skills/SKILL.md
	expect 1 'settings local aninhado' 'forbidden-path app/.claude/settings.local.json' bash "$script" index
	expect 1 'skills locais aninhadas' 'forbidden-path app/.claude/skills/SKILL.md' bash "$script" index
	git commit -q -m 'test: nested local files'
	expect 1 'settings local no histórico' 'forbidden-path app/.claude/settings.local.json' bash "$script" history

	new_repo root-claude
	mkdir -p .claude/skills
	echo '{}' > .claude/settings.local.json
	echo 'skill' > .claude/skills/SKILL.md
	git add -f -- .claude/settings.local.json .claude/skills/SKILL.md
	expect 1 'settings local na raiz no índice' 'forbidden-path .claude/settings.local.json' bash "$script" index
	expect 1 'skills locais na raiz no índice' 'forbidden-path .claude/skills/SKILL.md' bash "$script" index
	git commit -q -m 'test: root local files'
	expect 1 'settings local na raiz no histórico' 'forbidden-path .claude/settings.local.json' bash "$script" history
	expect 1 'skills locais na raiz no histórico' 'forbidden-path .claude/skills/SKILL.md' bash "$script" history

	# Só o lockfile da raiz é isento, e só da busca por e-mail.
	new_repo root-lockfile
	printf 'deprecated: contact %s
' "$mail" > pnpm-lock.yaml
	git add pnpm-lock.yaml
	expect 0 'e-mail no lockfile da raiz' '' bash "$script" index
	git commit -q -m 'test: root lockfile'
	expect 0 'histórico com e-mail no lockfile da raiz' '' bash "$script" history

	new_repo nested-lockfile
	mkdir app
	printf 'deprecated: contact %s
' "$mail" > app/pnpm-lock.yaml
	git add app/pnpm-lock.yaml
	expect 1 'e-mail em lockfile de subpasta' 'email app/pnpm-lock.yaml' bash "$script" index

	new_repo secret-lockfile
	echo "$fake" > pnpm-lock.yaml
	git add pnpm-lock.yaml
	expect 1 'segredo no lockfile da raiz' 'secret pnpm-lock.yaml' bash "$script" index

	new_repo format
	mkdir scripts "$base/format-bin"
	cp -- "$script" scripts/check-hygiene.sh
	printf '/scripts/\n' >> .git/info/exclude
	cat > "$base/format-bin/pnpm" <<'STUB'
#!/usr/bin/env bash
echo 'prettier substituto executado'
code=1
if [[ -n ${FORMAT_BATCH_LOG:-} ]]; then
	mapfile -t calls < "$FORMAT_BATCH_LOG"
	if (( ${#calls[@]} == 1 )); then
		code=2
	fi
	printf '%s\n' "$code" >> "$FORMAT_BATCH_LOG"
fi
exit "$code"
STUB
	chmod +x "$base/format-bin/pnpm"
	git rm -q -f ok.txt
	expect 2 'formatação com índice vazio' 'Nenhum arquivo no índice' bash "$format_script"
	echo 'sample' > ok.txt
	git add ok.txt
	echo 'unstaged' >> ok.txt
	expect 2 'formatação com árvore divergente' 'Adicione ao índice' bash "$format_script"
	git add ok.txt
	expect 2 'formatação com caminho fora do índice' 'somente caminhos de arquivos no índice' bash "$format_script" -- missing.txt
	expect 1 'formatação repassa código 1 do Prettier' 'prettier substituto executado' env PATH="$base/format-bin:$PATH" bash "$format_script"

	# Mais de 12.000 bytes de argumentos obrigam o xargs a abrir um terceiro lote.
	printf -v long_name '%0100d' 0
	for ((i = 1; i <= 130; i++)); do
		touch -- "$i-$long_name.txt"
	done
	git add -- ./*.txt
	batch_log="$base/format-batches"
	: > "$batch_log"
	expect 2 'formatação repassa o maior código dos lotes' 'prettier substituto executado' env PATH="$base/format-bin:$PATH" FORMAT_BATCH_LOG="$batch_log" bash "$format_script"
	if [[ $(cat "$batch_log") == $'1\n2\n1' ]]; then
		echo 'ok: formatação executa os três lotes na ordem esperada'
	else
		echo 'FALHOU: formatação não executou os três lotes na ordem esperada'
		failed=1
	fi

	[ "$failed" = 0 ]
)
