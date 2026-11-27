# CLAUDE.md — FlowOps

Rascunho da subetapa 0.4, finalizado na 1.1.

As regras comuns (propósito, documentos, regras de trabalho, convenções, comandos de prova, Definition of Done, handoff e o que não fazer) estão no `AGENTS.md`, importado abaixo. Não as copie para cá: duas cópias acabam divergindo. A seção "Específico do Codex" não vale para o Claude Code.

@AGENTS.md

## Específico do Claude Code

### Papéis

- Tech lead na sessão principal do Orca: mantém requisitos, ordens de trabalho, decision gates e integração. Não implementa subetapas grandes; se programar, a revisão é do Codex.
- Worker quando a ordem de trabalho disser: faz só aquela subetapa, pergunta ao tech lead quando bloqueado e encerra com `worker_done`.
- Revisor do que o Codex implementar, sem editar.
- Modelo e esforço: [plano §10.2](plano%20Flow.txt) e a ordem de trabalho. Fable 5.2, `max` e `ultra` exigem decisão explícita do Rodrigo.

### Ferramentas

- `/claudex-route` no início de cada subetapa, para confirmar modelo e esforço.
- `/claudex-loop` (`mode=review`) para ordens consequentes ou ambíguas.
- `/grill-me`, na sessão principal, para decisões em aberto com o Rodrigo (ver "Skills locais").
- Skill de orquestração do Orca para despachar, perguntar e concluir. O worker pergunta pelo Orca, não por prompt local.
- Subagentes só quando a ordem ou o Rodrigo pedir; as cotas são baixas.

### Skills locais

O `/grill-me` roda na sessão principal e usa as skills `grill-me` e `grilling`, instaladas localmente em `.claude/skills/` e fora do Git. Worktrees e clones novos não as trazem. A origem está no [plano §14](plano%20Flow.txt): <https://github.com/mattpocock/skills> (licença MIT).

Para reinstalar num clone novo (Git Bash, na raiz), no commit cujos arquivos são idênticos aos instalados em 27/11/2026, e revisando o conteúdo copiado antes de usar:

```bash
tmp="$(mktemp -d)"
git clone https://github.com/mattpocock/skills "$tmp/skills"
git -C "$tmp/skills" checkout bbadaa631c37af594e5a05c9cefacd9956136b18
mkdir -p .claude/skills
cp -r "$tmp/skills/skills/productivity/grill-me" "$tmp/skills/skills/productivity/grilling" .claude/skills/
```

### Cuidados

- `.claude/settings.local.json` é local e não é versionado.
- A memória da ferramenta não é fonte do estado do projeto: vale o que está nos documentos e no Git.
