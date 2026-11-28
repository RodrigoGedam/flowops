#!/usr/bin/env bash
set -euo pipefail

fail() {
	printf '%s\n' "$1" >&2
	exit 2
}

mode=--check
if [[ ${1:-} == --write ]]; then
	mode=$1
	shift
fi
if [[ ${1:-} == -- ]]; then
	shift
	(( $# > 0 )) || fail 'Informe ao menos um caminho depois de --.'
fi

top="$(git rev-parse --show-toplevel)" || fail 'Não foi possível localizar o repositório.'
cd "$top"
bash scripts/check-hygiene.sh index

tmp="$(mktemp -d)" || fail 'Não foi possível criar o diretório temporário.'
trap 'rm -f -- "$tmp/dirty" "$tmp/files" "$tmp/selected" "$tmp/status"; rmdir -- "$tmp"' EXIT

# O Prettier lê a pasta de trabalho. Ela precisa corresponder ao índice já conferido.
git diff --no-ext-diff --name-only -z -- >"$tmp/dirty" || fail 'Falha ao conferir alterações fora do índice.'
git ls-files -z --others --exclude-standard >>"$tmp/dirty" || fail 'Falha ao conferir arquivos não rastreados.'
if [[ -s "$tmp/dirty" ]]; then
	printf '%s\n' 'Adicione ao índice as alterações abaixo antes de formatar:' >&2
	while IFS= read -r -d '' path; do
		printf '  %q\n' "$path" >&2
	done <"$tmp/dirty"
	exit 2
fi

git ls-files --cached --deduplicate -z >"$tmp/files" || fail 'Falha ao listar o índice.'
list="$tmp/files"
if (( $# > 0 )); then
	# Aceita caminhos literais do índice. Uma pasta ou um glob poderia alcançar arquivos ignorados.
	declare -A tracked=()
	while IFS= read -r -d '' path; do
		tracked[$path]=1
	done <"$list"
	list="$tmp/selected"
	: >"$list"
	for path in "$@"; do
		path="${path#./}"
		[[ -n "$path" && ${tracked[$path]+set} ]] || fail 'Informe somente caminhos de arquivos no índice.'
		printf '%s\0' "$path" >>"$list"
	done
fi
[[ -s "$list" ]] || fail 'Nenhum arquivo no índice para formatar.'

# O NUL preserva espaços. O xargs interrompe em 255, então cada filho registra o código e devolve 0 ou 1.
xargs_code=0
xargs -0 -r -s 6000 bash -c '
	status=$1 mode=$2
	shift 2
	code=0
	pnpm exec prettier "$mode" --ignore-unknown -- "$@" || code=$?
	printf "%s\n" "$code" >>"$status" || exit 1
	(( code == 0 ))
' bash "$tmp/status" "$mode" <"$list" || xargs_code=$?

code=0
if [[ -s "$tmp/status" ]]; then
	while read -r batch_code; do
		if (( batch_code > code )); then
			code=$batch_code
		fi
	done <"$tmp/status"
fi
if (( xargs_code != 0 && (xargs_code != 123 || code == 0) )); then
	fail 'Falha ao executar o Prettier com xargs.'
fi
exit "$code"
