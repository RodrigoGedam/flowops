#!/usr/bin/env bash
# Checagem de higiene: segredos, e-mails, identidade, codificação e caminhos proibidos.
# Saída: 0 = limpo; 1 = achou ocorrência; 2 = a ferramenta falhou.
# Cada achado é impresso como "<categoria> <local>", nunca com o valor encontrado.
set -euo pipefail
# Locale fixo: as faixas das expressões e a leitura de bytes não mudam entre máquinas.
export LC_ALL=C

NOREPLY='79314470+RodrigoGedam@users.noreply.github.com'
# Uma única lista de segredos, usada em conteúdos, nomes de arquivos e mensagens.
SECRET_RE='(-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|(^|[^[:alnum:]])sk-[A-Za-z0-9_-]{20,})'
EMAIL_RE='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
# Só estes endereços podem aparecer. Ampliar a lista depende da revisão do Rodrigo.
ALLOWED_RE='^(79314470\+RodrigoGedam@users\.noreply\.github\.com|noreply@anthropic\.com|noreply@openai\.com|[^@]+@(example\.(com|org|net)|localhost|([A-Za-z0-9-]+\.)+(test|invalid)))$'

tmp=''
found=0
finished=0
where=''
name_result=''
hits=()
# Achados já impressos e nomes já examinados (o histórico repete os mesmos caminhos).
declare -A printed=()
declare -A names=()

cleanup() {
	local code=$?
	# Os temporários podem conter o que foi encontrado, por isso são sempre apagados.
	if [ -n "$tmp" ]; then
		rm -rf -- "$tmp" || finished=0
	fi
	# Só o caminho normal marca finished=1. Qualquer outra saída vira 2,
	# para um erro nunca passar por "limpo" (0) nem por "achado" (1).
	[ "$finished" = 1 ] || code=2
	exit "$code"
}
trap cleanup EXIT

fail() {
	printf 'erro da ferramenta: %s\n' "$1" >&2
	exit 2
}

usage() {
	printf 'uso: check-hygiene.sh index|identity|history|message <arquivo>\n' >&2
	exit 2
}

report() {
	local line="$1 $2"
	if [ -z "${printed[$line]+set}" ]; then
		printf '%s\n' "$line"
		printed[$line]=1
	fi
	found=1
}

# grep tem três resultados: 0 achou, 1 não achou e o resto é falha.
# Contar linhas esconderia a falha (zero linhas pareceria "limpo"); por isso o status é lido.
search() {
	local out="$1" code=0
	shift
	# Criar a saída antes: uma falha de redirecionamento devolve 1, igual a "não achou".
	: >"$out" || fail 'arquivo temporário'
	grep "$@" >"$out" || code=$?
	[ "$code" -le 1 ] || fail grep
	return "$code"
}

# Procura segredo e e-mail num texto já gravado em arquivo; as categorias ficam em "hits".
detect() {
	local file="$1"
	hits=()
	if search "$tmp/secret" -aqE -e "$SECRET_RE" -- "$file"; then
		hits+=(secret)
	fi
	if search "$tmp/emails" -aohE -e "$EMAIL_RE" -- "$file"; then
		# O que sobra depois de tirar os permitidos é achado.
		if search "$tmp/outside" -aviE -e "$ALLOWED_RE" -- "$tmp/emails"; then
			hits+=(email)
		fi
	fi
}

# Uso: scan_text <arquivo> <local> [categoria a ignorar].
scan_text() {
	local category
	detect "$1"
	for category in "${hits[@]}"; do
		[ "$category" = "${3:-}" ] || report "$category" "$2"
	done
}

# Examina o nome do arquivo com os mesmos padrões; o resultado fica em "name_result".
check_name() {
	local path="$1"
	if [ -z "${names[$path]+set}" ]; then
		printf '%s\n' "$path" >"$tmp/name" || fail 'arquivo temporário'
		detect "$tmp/name"
		names[$path]="${hits[*]}"
	fi
	name_result="${names[$path]}"
}

# Define em "where" como o arquivo pode ser citado. Um nome sensível nunca é impresso:
# o arquivo passa a ser identificado só pelo ID do objeto.
label_file() {
	local path="$1" oid="$2" category
	check_name "$path"
	where="$path"
	if [ -n "$name_result" ]; then
		where="blob:$oid"
		for category in $name_result; do
			report "$category" "$where"
		done
	fi
}

is_forbidden() {
	local path="/${1,,}"
	# Arquivos locais do agente, em qualquer caixa de letra.
	case "$path" in
		*/.claude/skills | */.claude/skills/* | */.claude/settings.local.json) return 0 ;;
	esac
	# .env e .env.* em qualquer pasta; o modelo .env.example é a única exceção.
	path="${path%/.env.example}"
	case "$path/" in
		*/.env/* | */.env.*/*) return 0 ;;
	esac
	return 1
}

check_encoding() {
	local path="$1" prefix data
	local -a attribute
	# Texto UTF-16 ou com NUL pode esconder valores da busca por bytes de texto.
	IFS= read -r -N 2 prefix <"$tmp/blob" || :
	if [[ "$prefix" == $'\xff\xfe' || "$prefix" == $'\xfe\xff' ]] || IFS= read -r -d '' data <"$tmp/blob"; then
		# A exceção vem do índice: o atributo binary desativa text explicitamente.
		git check-attr --cached -z text -- "$path" >"$tmp/attribute" || fail 'git check-attr'
		mapfile -d '' -t attribute <"$tmp/attribute"
		[ "${attribute[2]}" = unset ] || report encoding "$where"
	fi
}

check_index() {
	local top entry meta oid path ignored
	top="$(git rev-parse --show-toplevel)" || fail 'git rev-parse'
	cd "$top" || fail cd
	git ls-files -s -z >"$tmp/entries" || fail 'git ls-files'
	while IFS= read -r -d '' entry <&3; do
		# Cada entrada é "<modo> <objeto> <estágio><TAB><caminho>".
		meta="${entry%%$'\t'*}"
		path="${entry#*$'\t'}"
		oid="${meta#* }"
		oid="${oid%% *}"
		# O nome é conferido antes de qualquer linha que possa citar o caminho.
		label_file "$path" "$oid"
		if is_forbidden "$path"; then
			report forbidden-path "$where"
		fi
		# Lê o objeto do índice, não o arquivo da pasta: é ele que vai para o commit.
		git cat-file blob "$oid" >"$tmp/blob" || fail 'git cat-file'
		check_encoding "$path"
		# O lockfile é gerado a partir do registro npm e traz e-mails públicos de
		# mantenedores em avisos "deprecated". Só o da raiz (caminho exato) deixa de
		# ter e-mail apontado; a busca por segredos continua valendo nele.
		ignored=''
		[ "$path" != 'pnpm-lock.yaml' ] || ignored=email
		scan_text "$tmp/blob" "$where" "$ignored"
	done 3<"$tmp/entries"
	# "git status" também mostra os não rastreados: o nome deles precisa passar aqui antes.
	git ls-files -z --others --exclude-standard >"$tmp/untracked" || fail 'git ls-files'
	while IFS= read -r -d '' path <&3; do
		check_name "$path"
		if [ -n "$name_result" ]; then
			# O erro do Git citaria o nome sensível, por isso é descartado.
			oid="$(git hash-object -- "$path" 2>/dev/null)" || fail 'git hash-object'
			label_file "$path" "$oid"
		fi
	done 3<"$tmp/untracked"
}

check_identity() {
	local var ident
	for var in GIT_AUTHOR_IDENT GIT_COMMITTER_IDENT; do
		# O erro do git var pode citar o endereço, por isso é descartado.
		ident="$(git var "$var" 2>/dev/null)" || fail "git var $var"
		case "$ident" in
			*"<$NOREPLY> "*) ;;
			*) report email "$var" ;;
		esac
		# O nome pode carregar dados mesmo quando o endereço do Git confere.
		printf '%s\n' "${ident% <*}" >"$tmp/name" || fail 'arquivo temporário'
		scan_text "$tmp/name" "$var"
	done
}

check_message() {
	local file="$1"
	[ -f "$file" ] && [ -s "$file" ] || fail 'mensagem ausente ou vazia'
	cat -- "$file" >"$tmp/message" || fail 'leitura da mensagem'
	scan_text "$tmp/message" "$file"
}

check_history() {
	local hash meta path old new oid
	# Opções fixas: a configuração do usuário não pode esconder arquivos nem sujar a saída.
	local git_log=(git -c log.showRoot=true -c log.showSignature=false log)
	"${git_log[@]}" --all --format=%h >"$tmp/hashes" || fail 'git log'
	while IFS= read -r hash <&3; do
		# %B é a mensagem inteira: título, corpo e trailers.
		"${git_log[@]}" -1 --format=%B "$hash" >"$tmp/message" || fail 'git log'
		scan_text "$tmp/message" "$hash"
		# Autor e committer de todo commit precisam ser o noreply aprovado.
		"${git_log[@]}" -1 --format='%ae%n%ce' "$hash" >"$tmp/idents" || fail 'git log'
		if search "$tmp/other" -avxF -e "$NOREPLY" -- "$tmp/idents"; then
			report email "$hash"
		fi
		"${git_log[@]}" -1 --format='%an%n%cn' "$hash" >"$tmp/name" || fail 'git log'
		scan_text "$tmp/name" "$hash"
	done 3<"$tmp/hashes"
	# Todo nome que já existiu, com o ID do objeto; apagar depois não tira do histórico.
	"${git_log[@]}" --all --diff-merges=separate --no-renames --raw --no-abbrev -z --format= >"$tmp/raw" || fail 'git log'
	while IFS= read -r -d '' meta <&3; do
		# Cada entrada é ":<modos> <id antigo> <id novo> <letra>", um NUL e o caminho.
		meta="${meta##*$'\n'}"
		[ -n "$meta" ] || continue
		[[ "$meta" == :* ]] || fail 'saída inesperada do git log'
		IFS= read -r -d '' path <&3 || fail 'saída inesperada do git log'
		read -r _ _ old new _ <<<"$meta"
		# Numa remoção o ID novo é só zeros; vale o antigo.
		oid="$new"
		if [[ "$new" =~ ^0+$ ]]; then
			oid="$old"
		fi
		label_file "$path" "$oid"
		if is_forbidden "$path"; then
			report forbidden-path "$where"
		fi
	done 3<"$tmp/raw"
}

tmp="$(mktemp -d)" || fail mktemp

case "${1:-}" in
	index | identity | history)
		[ "$#" -eq 1 ] || usage
		"check_$1"
		;;
	message)
		[ "$#" -eq 2 ] || usage
		check_message "$2"
		;;
	*) usage ;;
esac

finished=1
exit "$found"
