# Registro de progresso

## 0.1 — PRD enxuto

- Data: 27/11/2026
- Fase / ID da tarefa: Etapa 0 / 0.1
- Branch e commit: não se aplica (etapa 0, sem Git)
- Objetivo e critérios de aceitação: PRD com público, hipótese, jornada, exemplos esperados e não objetivos. Aceite: o Rodrigo aprova escopo, não objetivos e exemplos; as perguntas abertas têm responsável e condição de fechamento.
- Alterações realizadas:
    - `PRODUCT.md` criado e revisado; está no rascunho 0.4 depois de três rodadas de revisão do Codex.
    - `plano Flow.txt` v0.4.1:
        - valores em centavos (`total_cents`, limite 50000);
        - nó `fault_injection` atrás de flag, com política para a flag desligada (recusa de disparo e reprocessamento; o worker checa a flag ao consumir a etapa);
        - fencing do lease com `clock_timestamp()` depois de travar a linha;
        - regra única de leitura do input e saída das etapas (gatilho e `fault_injection` com saída vazia);
        - 404 indistinguível entre organizações;
        - aceites da flag distribuídos entre 2.2, 2.3, 2.5, 2.6 e 3.4;
        - a retenção cobre só execuções terminais (rascunhos e versões não são expurgados).
- Arquivos relevantes: `PRODUCT.md`, `plano Flow.txt`, `docs/progress.md`
- Decisões e ADRs:
    - Com o Rodrigo, via /grill-me: persona técnica; hipótese não validada; centavos; demo sem ramo falso; `fault_injection`; interface em pt-BR; sucesso sem métricas de negócio.
    - Propostas pelo tech lead e aprovadas pelo Rodrigo em 27/11/2026: 404 indistinguível; dados fictícios como condição de uso; política da flag desligada.
    - Aprovados pelo Rodrigo junto com o PRD: marcos de conclusão (MVP = 0.1 a 4.4; release = + 6.1 a 6.3).
    - Os ADRs ficam para a 0.3.
- Documento técnico (docs/technical/): não se aplica (sem código)
- Worker e revisor: condução por Claude Code Opus 5.5 (tech lead, com o Rodrigo). Revisão pedida: Codex GPT-6.2 Sol medium; observado: gpt-6.2-sol, medium. Rodada 1: REVISE (8 achados). Rodada 2: REVISE (6 achados, todos aceitos). Rodada 3: REVISE (2 achados, aceitos: 404 do reprocessamento testado na 3.4 e das rotas da 3.6 na própria 3.6; prazo de retenção configurável com padrão de 30 dias). Rodada 4: APPROVED, com 1 achado baixo no plano (listagem da 3.6 retorna coleção da própria organização; 404 só para operações por ID), já aplicado.
- Comandos de validação e resultados reais: nenhum (sem código)
- Último commit verde: não se aplica
- Pendências, riscos e limitações: nenhuma pendência na 0.1. A aprovação anterior do plano (v0.4) não cobre as edições da v0.4.1; a revisão do PRD verifica a consistência entre os dois documentos.
- Próxima ação recomendada: 0.2 (especificação do motor).
- Estado: concluído e validado (PRD aprovado pelo Rodrigo em 27/11/2026, junto com os marcos de conclusão)

## 0.2 — Especificação do motor

- Data: 27/11/2026
- Fase / ID da tarefa: Etapa 0 / 0.2
- Branch e commit: não se aplica (etapa 0, sem Git)
- Objetivo e critérios de aceitação: especificar formato versionado do grafo, tipos de nó, validação, estados, transições, jobs, versão imutável e retomada. Aceite: cada regra tem exemplo e resultado esperado verificável por teste.
- Alterações realizadas:
    - `docs/specifications/engine.md` criado, com regras `ENG-*`, grafos válidos e inválidos e exemplos de ponta a ponta.
    - Decisões de Q01 a Q17 aplicadas: novas regras ENG-V27, ENG-V28, ENG-T08, ENG-P08 a ENG-P12 e ENG-R07; ENG-R01, ENG-F05, ENG-F06, ENG-E02, ENG-V12 e ENG-J09 ajustadas; marcas de proposta removidas; seção 10 trocada por "Decisões fechadas".
    - Revisão 1 do Codex aplicada (FLOW-REV-01 a 07): checagem de números no token; teto de 512 KB no transporte; profundidade máxima de 32; travas para arquivamento, publicação, disparo, reprocessamento e retenção; etapa em `worker_thread` com timeout e fencing; ordem dos erros pela entidade principal.
    - Novas regras: ENG-V29, ENG-T09, ENG-J16, ENG-J17, ENG-P13 a ENG-P18 e ENG-R08. Alteradas: ENG-E02, ENG-V27, ENG-V28, ENG-T08, ENG-S13, ENG-J05, ENG-J09, ENG-J12, ENG-P07, ENG-P10, ENG-P11, ENG-P12 e ENG-R01.
    - Q21 e Q22 aplicadas: nova regra ENG-P19; ENG-V28, ENG-V29, ENG-T09 e ENG-P17 ajustadas.
    - Q23 e Q24 aplicadas: ENG-T09 mantida sem nova restrição, com a exceção documentada; nova regra ENG-P20 (grafo com até 38 níveis).
    - Revisão 2 do Codex aplicada (FLOW-REV-08 a 11): leitor iterativo de tokens para todo JSON externo, no lugar do `JSON.parse` com reviver (profundidade do documento inteiro, membros repetidos e texto dos números); `schemaVersion` e `fail_first_n_attempts` validados sobre o token; rascunho guardado sem normalizar valores; trava do workflow em comando SQL próprio, antes de ler a última versão, com o cenário concorrente da primeira publicação.
    - Revisão 2, novas regras: ENG-L01 a ENG-L04. Alteradas: ENG-G01, ENG-G07, ENG-E02, ENG-V02, ENG-V14, ENG-V28, ENG-V29, ENG-P07, ENG-P11 a ENG-P15, ENG-P17, ENG-P19, ENG-P20 e ENG-R08, além do "Como ler".
    - Revisão 3 do Codex aplicada (FLOW-REV-12 a 14): a versão publicada guarda em `jsonb` o valor normalizado, em qualquer origem, nunca o texto; salvar rascunho, publicar e arquivar usam a mesma trava `FOR UPDATE`, e a publicação lê o rascunho só depois dela, com exemplo concorrente nas duas ordens; o 404 indistinguível vale depois da admissão do corpo pelo transporte e pelo leitor, com casos de corpo recusado.
    - Revisão 3, novas regras: ENG-P21 e ENG-P22. Alteradas: ENG-L01, ENG-P02, ENG-P15 e ENG-P19.
    - Esta seção de handoff.
- Arquivos relevantes: `docs/specifications/engine.md`, `docs/progress.md`
- Decisões e ADRs (27/11/2026, detalhes na seção 10 da especificação):
    - Rodrigo aprovou as recomendações de Q01 a Q10 e de Q14.
    - O tech lead aprovou as de Q11, Q12, Q13, Q15, Q16 e Q17.
    - O tech lead decidiu Q18 e Q20.
    - Rodrigo confirmou a Q19 (publicar workflow arquivado retorna 409 `workflow-archived`; arquivamento definitivo no MVP); a confirmação chegou ao worker por mensagem de orquestração.
    - O tech lead aceitou as recomendações de Q21, Q22, Q23 e Q24. Com isso, Q18 a Q24 estão fechadas; Q23 e Q24 resultaram na manutenção da ENG-T09 e na nova ENG-P20.
    - Os sete achados da revisão 1 foram aceitos pelo coordenador.
    - O tech lead aceitou os quatro achados da revisão 2 e decidiu as correções.
    - Detalhes decididos pelo worker nas próprias regras, sujeitos à revisão: JSON sintaticamente inválido → 400 `malformed-json` (ENG-L01); o envelope do corpo segue o limite da rota (ENG-L02); salvar rascunho recusa `schemaVersion` e `fail_first_n_attempts` numéricos fora do token aceito (ENG-P19); o reprocessamento trava o workflow antes da execução de origem (ENG-R08).
    - O tech lead aceitou os três achados da revisão 3 e decidiu as correções; o ajuste do plano e do PRD sobre o 404 fica com o tech lead.
    - Os ADRs ficam para a 0.3.
- Documento técnico (docs/technical/): não se aplica (sem código)
- Worker e revisor: worker Claude Code; pedido Claude Sonnet 5.5, high; observado no processo `--model claude-sonnet-5-5 --effort high`. Revisor: Codex; modelo/esforço informados pelo coordenador: GPT-6.2 Sol high (não observados por este worker). Rodada 1: REVISE (7 achados, todos aceitos). Rodada 2: REVISE (4 achados, todos aceitos). Rodada 3: REVISE (3 achados, todos aceitos).
- Comandos de validação e resultados reais:
    - Script Node sobre `engine.md`: 83 blocos JSON válidos; 149 regras, sem ID duplicado ou referência a regra inexistente; tabelas com colunas consistentes; sem byte nulo, CRLF, indentação por espaço ou espaço no fim de linha; nenhuma marca de proposta pendente.
    - Segundo script Node: conferidos as profundidades dos exemplos de ENG-V29 e ENG-P20, o tamanho do corpo com 200.000 arrays (400.094 bytes, abaixo de 512 KB) e os tokens de `fail_first_n_attempts`.
    - Experimento anterior no Node v24.21.0 local, fora do projeto: com 200.000 níveis, o parse sem reviver passa e o com reviver e o `JSON.stringify` estouram a pilha; `terminate` encerrou uma thread em laço síncrono enquanto o loop principal seguia ativo.
    - A correção semântica das regras foi revista só por leitura: não há leitor, motor, banco nem testes; as regras de concorrência não foram executadas.
- Último commit verde: não se aplica
- Pendências, riscos e limitações: nenhuma questão aberta na especificação. O leitor de tokens é código próprio a implementar e testar. Guardar o rascunho com o texto recebido (ENG-P19) condiciona o schema da 2.3, porque `jsonb` não preserva o texto. Frações dentro do limite numérico podem arredondar, inclusive para zero (ENG-L04, ENG-P02). Salvar o rascunho de workflow arquivado foi decidido na ENG-P19: 409 `workflow-archived`.
- Próxima ação recomendada: 4ª rodada de revisão do Codex.
- Estado: em andamento (aguardando revisão do Codex)
- Nota do tech lead (27/11/2026): fechados os dois pontos do relatório da rodada 3. Salvar o rascunho de um workflow arquivado retorna 409 `workflow-archived` (ENG-P19, editada pelo tech lead), e o PRD passa a citar o membro repetido entre as recusas antes do 404.
- Revisão rodada 4 (27/11/2026, Codex GPT-6.2 Sol high): APPROVED. Dois achados baixos fora do engine.md (PRD: caso de isolamento; plano: aceite da 3.6; progress: pendência já fechada) foram corrigidos pelo tech lead. A aprovação confere com o engine.md atual (verificação do claudex-loop). Estado: aguardando aprovação do Rodrigo.
- Estado final da 0.2: concluído e validado (engine.md aprovado pelo Rodrigo em 27/11/2026, junto com as decisões do tech lead tomadas na revisão).

## 0.3 — ADRs e C4

- Data: 27/11/2026
- Fase / ID da tarefa: Etapa 0 / 0.3
- Branch e commit: não se aplica (etapa 0, sem Git)
- Objetivo e critérios de aceitação: registrar em ADRs curtos as decisões já aprovadas, sem nova comparação, e desenhar os diagramas C4 de contexto e de contêineres. Aceite: cada ADR tem contexto, decisão, alternativa descartada, consequências e condição de revisão (e status); o Rodrigo aprova.
- Alterações realizadas:
    - ADRs 0001 a 0008 criados, com índice em `docs/adr/README.md`.
    - `docs/architecture/c4.md` criado com os diagramas de contexto (nível 1) e de contêineres (nível 2), em `flowchart` do Mermaid.
    - Esta seção de handoff.
    - Revisão rodada 1 aplicada (FLOW-03-01 a 08):
        - 01, ADR 0002: três condições do fencing sob a trava da linha do job, para heartbeat, conclusão, retentativa e falha (ENG-J06, plano §4.4).
        - 02 e 03, ADR 0005: ordem admissão → consulta com escopo (404) → validações, com exemplo; o filtro pela sessão vale para operações em nome do usuário, e captura e retenção são rotinas internas (ENG-J03, ENG-R08).
        - 04, ADR 0006: origens direta, seed e rascunho separadas, com a ordem da ENG-P21; frase sobre precedência ajustada.
        - 05, ADR 0008: logs de execução limitados a IDs e estados, sem payloads, literais de `config` ou segredos.
        - 06, índice e ADRs: status Aceito mantido; nota única de aceite no `docs/adr/README.md`; marcações locais removidas de 0003, 0004, 0007 e 0008.
        - 07, C4 de contexto: e-mail, Slack e Discord em grupo de backlog sem subetapa; notificação da 5.1 marcada como simulada.
        - 08, C4 de contêineres: seta de sucesso e legenda ajustadas (retentativa, falha terminal e etapa `skipped` sem job).
    - No ADR 0008, a linha de idioma passou a citar o README em português, como no plano §5 atual.
- Arquivos relevantes: `docs/adr/`, `docs/architecture/c4.md`, `docs/progress.md`
- Decisões e ADRs:
    - Nenhuma decisão reaberta: 0001 motor próprio; 0002 fila no PostgreSQL; 0003 NestJS com Fastify; 0004 autenticação; 0005 multi-tenancy; 0006 leitor de JSON e armazenamento; 0007 formatação e lint; 0008 convenções.
    - A redação das justificativas, consequências e condições de revisão escritas na 0.3 aguarda o aceite do Rodrigo (nota no `docs/adr/README.md`). Também são texto do worker, sem base nas fontes, as alternativas descartadas de 0003, 0007 e 0008; a nota não cita alternativas pelo nome.
    - Os oito achados da rodada 1 foram aceitos pelo tech lead em 27/11/2026.
- Documento técnico (docs/technical/): não se aplica (sem código)
- Worker e revisor: worker Claude Code; pedido Claude Sonnet 5.5, medium; observado no processo da redação `--model claude-sonnet-5-5 --effort medium` e, na aplicação da rodada 1, `--effort medium` (sem `--model` na linha de comando; a sessão se identifica como `claude-sonnet-5-5`). Revisor: Codex; modelo/esforço informados pelo coordenador: GPT-6.2 Sol medium (não observados por este worker). Rodada 1: REVISE (8 achados, todos aceitos).
- Comandos de validação e resultados reais:
    - Depois da rodada 1, por busca e leitura: os 8 ADRs seguem com as 6 seções e status Aceito; sem marcações locais restantes; alvos dos links, âncoras e regras `ENG-*` conferidos; nos ADRs, no índice e no `c4.md` a busca não achou CR, indentação com espaço, espaço no fim da linha, linhas em branco duplicadas nem falta de newline final. Mermaid continua sem validação de sintaxe ou renderização.
    - Na redação inicial, conferência só por leitura (busca no conteúdo e lista de arquivos): os 8 ADRs têm as 6 seções, na ordem, e status "Aceito — 27/11/2026"; os arquivos apontados pelos links existem e as âncoras correspondem a títulos do PRD e do `engine.md`; as regras `ENG-*` citadas existem no `engine.md` (conferidas contra a leitura); nos ADRs, no índice, no `c4.md` e neste arquivo, a busca não achou CR, linha indentada com espaço nem espaço no fim da linha; nenhum arquivo de `docs/` ficou sem newline final.
    - Não executado: a sintaxe e a renderização dos diagramas Mermaid não foram validadas. A instalação temporária do Mermaid fora do projeto, junto com um script de checagem, foi negada pelo controle de permissões da sessão e não foi repetida.
- Último commit verde: não se aplica
- Pendências, riscos e limitações:
    - As cinco contradições apontadas na redação (cabeçalho do `engine.md`, README no plano §5, PRD §8 e §10 e fencing no plano §4.4) aparecem corrigidas nos arquivos atuais; este worker não editou o plano, o PRD nem o `engine.md`.
    - Mermaid não validado.
    - O ADR 0004 receberá a nota com o resultado do spike da 3.1a.
- Próxima ação recomendada: 2ª rodada de revisão do Codex (sem editar) e depois aprovação do Rodrigo.
- Estado: em andamento (aguardando revisão do Codex e aprovação do Rodrigo)
- Revisão rodada 2 (27/11/2026, Codex GPT-6.2 Sol medium): APPROVED, sem achados. O Mermaid foi conferido só por leitura. Estado: aguardando aprovação do Rodrigo, que inclui a redação pendente sinalizada no índice.
- Estado final da 0.3: concluído e validado (ADRs, índice, C4 e a redação escrita na 0.3 aprovados pelo Rodrigo em 27/11/2026).

## 0.4 — Backlog e ordens de trabalho

- Data: 27/11/2026
- Fase / ID da tarefa: Etapa 0 / 0.4
- Branch e commit: não se aplica (etapa 0, sem Git)
- Objetivo e critérios de aceitação: confirmar ou ajustar a divisão das etapas 1 a 4, rascunhar `AGENTS.md` e `CLAUDE.md` e preparar a ordem de trabalho da 1.1. Aceite: toda subetapa até a 4.4 tem objetivo, aceite e roteamento; o Rodrigo autoriza iniciar a implementação.
- Alterações realizadas:
    - `docs/specifications/backlog.md`: 34 subetapas de 1.1 a 4.4 (eram 23; 33 antes da revisão 1), matriz de rastreabilidade e mudanças propostas para o plano.
    - Divisões propostas: 2.1 e 2.5 (a, b, c); 2.2, 2.3, 2.4, 2.6, 3.4, 3.5 e 3.6 (a, b).
    - `AGENTS.md` com as regras comuns e a seção do Codex; `CLAUDE.md` importa o `AGENTS.md` (`@AGENTS.md`) e acrescenta só o específico do Claude Code, como pede o plano §12.
    - `docs/work-orders/1.1.md`: ordem de trabalho da 1.1, com o bootstrap e a publicação fora do escopo.
    - Esta seção de handoff.
    - Revisão rodada 1 aplicada (FLOW-04-01 a 12):
        - 01: a 2.4b entrega a falha terminal transacional completa (S15), reutilizada na 2.5b e na 3.4a; matriz e teste de recaptura atualizados; a 2.4b passou a G.
        - 02: nova divisão 2.5b (persistência de todos os resultados, com retentativa) e 2.5c (worker e histórico), antes da API; a 3.4a virou a prova de retentativas e timeout; `abandoned` só na recaptura após perda do lease.
        - 03: a 2.6a exige falha de inicialização fora do ambiente local; a restrição só sai na 3.2, com autorização por organização.
        - 04 e 05: na 3.4b, fixture que apaga a origem entre os comandos e testes HTTP de `trigger_kind` e `reprocessed_from`; na 3.5a, o caso após o expurgo e as duas ordens com a retenção real; distinção registrada na matriz (R08).
        - 06 e 07: 3.6b publica rascunho com ciclo (422, ENG-P01); 4.4 exige a jornada completa sem seed.
        - 08 a 10 (ordem 1.1): retomada a partir do primeiro passo incompleto; busca de segredos só com caminhos e códigos de saída, antes de cada commit; lista dos documentos que o Prettier pode reformatar, com conferência de cada diff.
        - 11: linhas da 2.6a e da 2.6b na tabela de roteamento, com a revisão cruzada. A origem registrada é a do plano §10.4 (`Sol medium -> Sonnet medium`), que difere do texto do achado (`Sol medium -> Sol medium`). O worker perguntou ao coordenador, que encerrou sem responder e devolveu a decisão; o worker manteve o texto do plano, sujeito à confirmação do tech lead.
        - 12: o `AGENTS.md` registra o worktree por worker a partir da 1.2; o `CLAUDE.md` não mudou.
        - Cobertura: a coluna "Testa" inclui a prova de ponta a ponta de J13, P07 e T06 na 3.5b.
    - Decisões do Rodrigo P1 a P3 aplicadas na ordem 1.1 e na seção 5 do backlog.
    - Revisão rodada 2 aplicada (FLOW-04-R2-01 a 06):
        - R2-01 (ordem 1.1): antes de cada commit, autor e committer efetivos são comparados com o `noreply`, com saída só `confere` ou `diverge`; padrão genérico de e-mail com lista permitida (`noreply` e domínios de exemplo), informando só caminho e contagem; nenhuma prova imprime endereço.
        - R2-02: arquivos locais ausentes do índice antes de cada commit e de todo o histórico alcançável (bloco D), também antes de qualquer push.
        - R2-03 (backlog): a 3.2 retira só o modo local sem sessão; a abertura a terceiros depende do aceite da 3.5a e de autorização explícita do Rodrigo.
        - R2-04: a 3.1a define a estratégia e a 3.2 prova identidade, organização e membership `owner` atômicas ou recuperáveis, com falha intermediária e rotas bloqueadas.
        - R2-05: a 4.3 envia o texto JSON digitado, com o caso de número fora do limite e de membro repetido; matriz atualizada (L03 e P11 testadas também na 4.3).
        - R2-06: o `CLAUDE.md` registra o `/grill-me` na sessão principal, as skills fora do Git, a origem (plano §14) e a reinstalação.
    - Ajuste do tech lead depois da rodada 2 (ordem 1.1): corpo e trailers permitidos nos commits; `noreply@anthropic.com` na lista permitida; novo bloco E, que busca e-mails nas mensagens (`%B`, commit a commit, para informar hash e contagem) no histórico inteiro e no último commit, depois de cada commit e antes de qualquer push. Substitui a regra de commits só com o título, que o worker tinha acrescentado na rodada 2.
    - Segundo ajuste do tech lead (ordem 1.1): `noreply@openai.com` na lista permitida; bloco E dividido em E1, que confere o arquivo da mensagem antes do commit e só então usa `git commit -F`, e E2, a prova sobre o histórico (mantida depois de cada commit, na retomada, no fim e antes de push); amend só da mensagem do último commit nunca publicado, sem consulta.
    - Revisão rodada 3 aplicada (3 achados, ordem 1.1):
        - R3-01 e R3-02: os pipelines dos blocos C, D, E1 e E2 foram trocados por um único script, `scripts/check-hygiene.sh` (`index`, `identity`, `message`, `history`; saídas 0, 1 e 2), com o texto completo na ordem, a ser criado na 1.1 pelo worker dela. Cada leitura tem o status conferido; saída inesperada vira 2; um autoteste (bloco E) cobre caso limpo, segredo falso em arquivo e em mensagem e falha simulada.
        - Além da lista de requisitos, `history` também confere autor e committer de cada commit, para não perder a prova pedida na decisão P2.
        - R3-03: o handoff versionado da 1.1 vai até o estado anterior ao commit final; a prova do HEAD final vai no `worker_done` e nas evidências da revisão de inspeção (passo 10 e aceite 8).
    - Revisão rodada 4 aplicada (FLOW-04-R4-01 a 04, ordem 1.1):
        - R4-01: o script examina nomes de arquivos do índice e do histórico com os mesmos padrões; nome sensível sai com 1 e é citado só por `blob:<ID>`. Os blocos que listam caminhos (retomada, A, B e o passo de formatação) passam antes pela checagem. Para `git status` ficar coberto, `index` também confere o nome dos não rastreados, além do pedido.
        - R4-02: a instalação congelada e a formatação em checkout limpo foram para o bloco F, depois do commit final, sobre o HEAD final, com o hash do checkout conferido; o ponto de corte do handoff não mudou.
        - R4-03: `.env` e `.env.*` entraram nos caminhos proibidos, com exceção de `.env.example`.
        - R4-04: o autoteste sai com código diferente de zero se uma preparação ou expectativa falhar, e mantém o resumo. O caso do nome sensível foi lido como "o caso precisa sair com 1": o autoteste inteiro sai com 0 quando tudo passa.
    - Rodada 5 (REVISE, 3 achados) aplicada na ordem 1.1, sem nova revisão, por decisão do Rodrigo; a cobertura independente fica para a inspeção da 1.1:
        - R5-01: o Prettier recebe só os caminhos conferidos pelo `index` (bloco G; no bloco F, os do checkout limpo), nunca `.`; os scripts `format` e `format:check` ficam sem caminho fixo.
        - R5-02: na retomada, o passo 10 só está completo com evidência de sucesso do bloco F e hash igual ao HEAD atual.
        - R5-03: a retomada registra só `remote configurado` ou `sem remote`, sem URL, e para se houver remote.
- Arquivos relevantes: `docs/specifications/backlog.md`, `AGENTS.md`, `CLAUDE.md`, `docs/work-orders/1.1.md`, `docs/progress.md`
- Decisões e ADRs: nenhuma decisão reaberta e nenhum ADR alterado. O plano, o PRD, o `engine.md` e os ADRs não foram editados. Divisões, ajustes de distribuição e de roteamento da seção 5 do backlog são propostas: o tech lead as aplica no plano depois da aprovação.
    - P1 (Rodrigo, 27/11/2026): o `plano Flow.txt` vai para o repositório público como está.
    - P2 (Rodrigo, 27/11/2026): autor dos commits configurado só no repositório (sem `--global`), com o nome do Rodrigo e o endereço `noreply` do GitHub; o e-mail pessoal não aparece em commit nem em arquivo; a prova da 1.1 confere `%ae` e `%ce` no histórico e informa só `confere` ou `diverge` (rodada 2).
    - P3 (Rodrigo, 27/11/2026): `.claude/skills/` fica fora do repositório, no `.gitignore` da 1.1; a prova confere que `git ls-files` não lista nada ali. Isso altera o primeiro commit descrito no plano §10.1, a aplicar pelo tech lead.
    - Os 12 achados da rodada 1 foram aceitos pelo tech lead em 27/11/2026.
    - Os 6 achados da rodada 2 foram aceitos em 27/11/2026. O tech lead decidiu que o e-mail pessoal não é passado ao worker em nenhuma forma, porque o padrão genérico já o cobre.
    - Tech lead (27/11/2026): não proibir corpo nem trailers nos commits; permitir `noreply@anthropic.com`, o trailer `Co-Authored-By` dos agentes, e conferir as mensagens de commit informando só hash e contagem.
    - Tech lead (27/11/2026): permitir `noreply@openai.com`; conferir a mensagem antes de cada commit; o worker pode corrigir por `git commit --amend`, sem consulta, só a mensagem de commit nunca publicado. É uma exceção à proibição de reescrever histórico e passa a valer com a aprovação da ordem 1.1 pelo Rodrigo.
    - Os 3 achados da rodada 3 foram aceitos em 27/11/2026, com a decisão do tech lead de usar um único script versionado. O `AGENTS.md` e o plano §11 limitam as correções a 2 rodadas antes de a decisão ir ao Rodrigo; este worker não foi informado de uma decisão do Rodrigo sobre a rodada 3.
    - O Rodrigo autorizou a 4ª rodada de correção em 27/11/2026 (informado pelo coordenador). Os 4 achados foram aceitos.
    - Rodrigo, 27/11/2026: o orçamento de revisão acabou; aplicar os 3 achados da rodada 5 sem nova revisão, com cobertura pela inspeção da 1.1.
    - Rodrigo, 27/11/2026: aprovada a exceção de `git commit --amend` só para a mensagem do último commit nunca publicado, nas condições do bloco D da ordem 1.1.
    - Rodrigo, 27/11/2026: autorizado iniciar a implementação, começando pela 1.1 local (`git init` e commits locais, sem push nem remote).
- Documento técnico (docs/technical/): não se aplica (sem código)
- Worker e revisor: worker Claude Code; pedido Claude Sonnet 5.5, medium; observado no processo `--model claude-sonnet-5-5 --effort medium`. Na aplicação da rodada 1, observado `--effort medium` (sem `--model` na linha de comando; a sessão se identifica como `claude-sonnet-5-5`). Revisor: Codex; modelo/esforço informados pelo coordenador: GPT-6.2 Sol medium (não observados por este worker). Rodada 1: REVISE (12 achados, todos aceitos). Na aplicação da rodada 2, observado `--effort medium` (sem `--model` na linha de comando; a sessão se identifica como `claude-sonnet-5-5`). Rodada 2: REVISE (6 achados, todos aceitos); o coordenador não informou o modelo do revisor nesta rodada. Nos dois ajustes do tech lead, observado `--effort medium` (sem `--model` na linha de comando; a sessão se identifica como `claude-sonnet-5-5`). Na rodada 3, o mesmo foi observado. Rodada 3: REVISE (3 achados, todos aceitos); o coordenador não informou o modelo do revisor. Na rodada 4, observado no processo `--effort medium` (sem `--model` na linha de comando; a sessão se identifica como `claude-sonnet-5-5`). Rodada 4: REVISE (4 achados, todos aceitos; correção autorizada pelo Rodrigo); o coordenador não informou o modelo do revisor. Rodada 5: REVISE (3 achados, aplicados sem nova revisão); o coordenador não informou o modelo do revisor. Na aplicação, observado no processo `--effort medium` (sem `--model` na linha de comando; a sessão se identifica como `claude-sonnet-5-5`).
- Comandos de validação e resultados reais:
    - Depois da rodada 5: script de cobertura sem problemas (149/149 regras, 34 subetapas) e ensaio numa cópia descartável, sem instalar nada: `bash -n` sem erro no script e nos blocos de retomada e A a G; o autoteste (bloco E) saiu com 0 e `autoteste: ok` em 18 casos; o script é o mesmo da rodada 4. Com `pnpm` simulado e um remote fictício: a retomada sem remote listou o estado e, com remote, registrou só `remote configurado`, sem nome nem URL, e parou; o bloco G passou ao `pnpm` o não rastreado e nomes com espaço, sem `.` nem ignorados, e não o chamou quando o `index` acusou; o bloco F não usou `.` e, com o Prettier reprovando, saiu com 123 sem `prova final: ok`. A primeira execução marcou falha só porque o ensaio esperava código 1 nesse último caso; corrigida a expectativa, o ensaio foi repetido sem falhas. Prettier e pnpm reais não foram executados.
    - Depois da rodada 4: script de cobertura sem problemas (149/149 regras, 34 subetapas) e ensaio numa cópia descartável, sem instalar nada, com o script e os blocos extraídos da própria ordem: `bash -n` sem erro no script e nos blocos de retomada, A, B, C, D, E e F; o autoteste (bloco E) saiu com 0 e `autoteste: ok` em 18 casos; com um script que aprova tudo e com falhas de preparação (`git init`, `git commit`, `mktemp`), saiu com código diferente de zero e `autoteste: FALHOU`. Nos casos extras: documentos atuais com `index` 0; nomes sensíveis citados só por `blob:<ID>` no índice, nos não rastreados e no histórico com merge, sem imprimir os valores fictícios; blocos A e retomada sem listar caminhos quando há achado; `.env` e `.env.*` acusados, `.env.example` e `.envrc` aceitos. Os blocos B e F rodaram com um `pnpm` simulado (F aprovou o caso limpo e reprovou instalação com erro, formatação permissiva ou com erro e árvore suja); com o `pnpm` real não foram executados. A primeira execução do ensaio reprovou o bloco F por um arquivo não rastreado deixado pelo próprio ensaio; depois de removê-lo, o ensaio inteiro foi repetido sem falhas.
    - Depois da rodada 3: script de cobertura sem problemas (149/149 regras, 34 subetapas) e ensaio numa cópia descartável, sem instalar nada, com o script e os blocos extraídos da própria ordem: `bash -n` sem erro; o autoteste (bloco E) terminou em `autoteste: ok`; nos casos extras, `index` saiu com 0 sobre os documentos atuais e o próprio script, o bloco C fez o commit limpo e recusou uma mensagem com endereço fictício, achados em arquivo, binário, mensagem, identidade, caminho proibido e outra branch saíram com 1, falhas simuladas de `git`, `grep`, `mktemp` e `sort` e usos inválidos saíram com 2, e a correção por amend deixou o índice intacto e `history` com 0. Nenhum valor fictício apareceu na saída. Os passos 7 a 10 da ordem continuam sem ensaio.
    - Depois do segundo ajuste: sem novo ensaio, por decisão do tech lead (só se a mudança quebrasse o bloco). Executados: script de cobertura sem problemas (149/149 regras, 34 subetapas), `bash -n` sem erro nos blocos C, D, E1 e E2 e conferência de que `email` e `allowed` têm um único valor nas três definições. O E1, o amend com `--only` e o endereço da OpenAI na lista não foram executados.
    - Depois do ajuste do tech lead, o script de cobertura e o ensaio dos blocos C, D e E, extraídos do documento, numa cópia descartável: cobertura sem alteração (149/149 regras, 34 subetapas, 0 problemas); padrões iguais em C e E; E liberou histórico sem commits, mensagem sem corpo e corpo com o trailer permitido e endereços de exemplo; E apontou, só com hash e contagem, endereços fictícios fora da lista em corpo, trailer, título e outra branch, inclusive depois de um commit limpo; C aceitou o trailer permitido em arquivo e recusou 3 endereços semelhantes; os casos anteriores de C e D se repetiram; fora de um repositório, os três blocos informaram erro. Nenhum endereço apareceu na saída.
    - Depois da rodada 2, o script de cobertura: 149 regras no `engine.md` e 149 na matriz, 34 subetapas, zero regras sem dono, nenhum teste antes da implementação e nenhum outro problema.
    - Depois da rodada 2, ensaio dos blocos C e D da ordem 1.1, extraídos do documento, numa cópia descartável: liberação com os documentos atuais e com endereços permitidos; `diverge` com autor, committer ou identidade ausente; bloqueio com arquivos locais, segredo fictício e 4 endereços fictícios fora da lista (só caminho e contagem); o bloco D acusou uma skill já removida e um autor divergente no histórico; fora de um repositório, os blocos informaram erro. Nenhum endereço apareceu na saída. Os passos 7 a 10 continuam sem ensaio.
    - Os arquivos das skills locais têm o mesmo hash dos do repositório de origem no commit citado no `CLAUDE.md` (consulta pública à API do GitHub, só leitura). O roteiro de reinstalação não foi executado.
    - Depois da rodada 1, o mesmo script: 149 regras no `engine.md` e 149 na matriz, 34 subetapas, zero regras sem dono, nenhum teste antes da implementação e nenhum outro problema. O script passou a ignorar notas entre parênteses nas células da matriz.
    - Ensaio dos passos 1 a 6 da ordem 1.1 numa cópia descartável, fora do projeto: 21 arquivos no índice com LF, `settings.local.json` e skills ignorados, autor e committer só com o `noreply`; o bloco C terminou com código 1 sem ocorrência e com código 0, listando só o caminho, para valores fictícios. O caso de erro da ferramenta e os passos 7 a 10 não foram ensaiados. A pasta do projeto continua sem `.git`.
    - Redação inicial (antes da rodada 1):
        - Script Node temporário, fora do projeto: 149 IDs `ENG-*` no `engine.md` e 149 na matriz, sem repetição nem regra sem dono; matriz coerente com o campo "Regras ENG" das 33 subetapas; nenhum teste de regra antes da primeira implementação; dependências só em subetapas anteriores; visão geral coerente com os blocos (estimativa e roteamento).
        - No mesmo script, nos arquivos desta subetapa: links relativos existentes (âncoras não conferidas), sem CR, indentação com espaço, espaço no fim da linha ou falta de newline final; `AGENTS.md` com 110 linhas e `CLAUDE.md` com 29. A busca de segredos da ordem 1.1, aplicada à pasta, não achou nada.
        - Não executado: Prettier, a importação `@AGENTS.md` numa sessão nova e os comandos da ordem 1.1. A cobertura de cada regra pelos aceites foi conferida só por leitura.
- Último commit verde: não se aplica
- Pendências, riscos e limitações:
    - Mais subetapas significam mais revisões cruzadas, com cotas baixas.
    - Onze subetapas são G e podem precisar de nova divisão na hora da ordem de trabalho.
    - Não está verificado o que o Prettier mudará nos documentos aprovados; a ordem 1.1 traz o procedimento.
    - As skills ficam só na pasta local: worktrees criados a partir da 1.2 não as recebem.
    - O script não lê mensagens de tags anotadas, notas do Git, conteúdo de arquivos de commits antigos, nomes de branches e tags nem o reflog. Ele lê um arquivo e um commit por vez, e ficará mais lento quando o repositório crescer.
    - Nomes de imagem em resolução dobrada (com `@2x.` antes da extensão) casam com o padrão de e-mail e bloqueiam o commit.
    - Os blocos F e G não foram executados com pnpm e Prettier reais.
    - As mudanças da rodada 5 não tiveram revisão independente: a inspeção da 1.1 precisa cobri-las.
    - Os scripts `format` e `format:check` não têm caminho fixo: a CI (1.3) precisa passar a lista de arquivos.
    - O cabeçalho do backlog ainda o descreve como proposta aguardando aprovação; não foi editado nesta tarefa.
    - O script ainda não existe no repositório: a 1.1 o cria a partir do texto da ordem.
    - O amend resolve só o último commit; um commit anterior, publicado ou alcançável por outra ref depende do Rodrigo. O commit substituído continua no reflog local, que `history` não lê.
    - A lista permite os trailers `noreply@anthropic.com` e `noreply@openai.com`. Não foi verificado qual endereço o Codex usa; outro endereço é barrado por `message` antes do commit.
    - Qualquer endereço fora da lista (por exemplo, em um lockfile) para a 1.1 até o Rodrigo revisar.
    - Sem autorização para o repositório remoto, a 1.3 fica bloqueada.
- Próxima ação recomendada: o tech lead despacha a 1.1 conforme a ordem (inspeção cobrindo as mudanças da rodada 5) e aplica no plano as mudanças propostas na seção 5 do backlog.
- Estado: concluído e validado, com a ressalva de que os 3 achados da rodada 5 foram aplicados sem nova revisão independente, por decisão do Rodrigo; a cobertura fica para a inspeção da 1.1.

## 1.1 — Repositório e padrões

- Data: 27/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.1.
- Branch e commit: `etapa/1.1-repositorio-e-padroes` em `cc171fd3a5dab4cc25f3aa7a9ed6a67c89603abe` antes do commit final. Raiz de `main` em `32396996e08d7244aa8e987db7c3c51fd756b948`.
- Objetivo e critérios de aceitação: bootstrap local, workspace com versões fixadas, higiene antes e depois de cada commit, padrão de formatação e documentação de retomada. A prova em checkout limpo fica vinculada ao HEAD final no Orca, conforme a [ordem 1.1](work-orders/1.1.md).
- Alterações realizadas: Git inicializado em `main` e autor configurado no repositório. Workspace privado e lockfile em `5b363fadc67360c94c7b7229bff59207d9b826a8`. Formatação de dez documentos aprovados em `d20acfc0843a8a76f3205cf292489a9aa27c6ecc`. Configuração do Prettier e scripts em `cc171fd3a5dab4cc25f3aa7a9ed6a67c89603abe`, incluindo a normalização das aspas do YAML do workspace.
- Arquivos relevantes: `.gitignore`, `.gitattributes`, `.editorconfig`, `scripts/check-hygiene.sh`, `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.nvmrc`, `.prettierrc.json`, `.prettierignore`, `AGENTS.md`, `CLAUDE.md`, `README.md` e `docs/technical/`.
- Decisões e ADRs: P1 a P4 da ordem aplicadas, sem alteração de conteúdo nos ADRs. Prettier 3.10.0 fixado conforme a documentação oficial. O script de higiene foi extraído da ordem e o `.editorconfig` conferido com o plano §9. A autorização cobre a execução local.
- Documento técnico: [1.1 — Repositório e padrões](technical/1.1-repositorio-e-padroes.md), listado no [índice técnico](technical/README.md).
- Worker e revisor: pedido Codex GPT-6.2 Sol medium, observado no processo `-m gpt-6.2-sol` e `model_reasoning_effort=medium`. Revisor pedido Claude Code Sonnet 5.5 medium, observação pendente.
- Comandos de validação e resultados reais antes do commit final:
    - `bash -n scripts/check-hygiene.sh`: código 0. Bloco E: código 0, 18 casos aprovados e resumo `autoteste: ok`.
    - Bloco A: `index` saiu com 0. Os 22 arquivos iniciais estavam em LF no índice e na pasta. As duas regras locais de `.claude/` apareceram em `git check-ignore -v`.
    - Blocos C e D: nos quatro commits anteriores, `index`, `identity`, `message` e `history` saíram com 0 e sem achados. A primeira tentativa de localizar o bloco C por um trecho compartilhado com o autoteste parou antes de executar o bloco e foi repetida com um trecho exclusivo.
    - `pnpm install`: código 0, Prettier 3.10.0 instalado como dependência de desenvolvimento. Bloco B: Node 24.21.0, pnpm 12.21.0, instalação congelada com código 0. `index` e `history` passaram antes das listagens. A raiz de `main` contém `.editorconfig` e o script. Os 28 arquivos rastreados exibiram LF no índice e na pasta.
    - Bloco G: código 123 na primeira execução, com dez documentos aprovados e o YAML do workspace fora do padrão. Os diffs de cada documento foram conferidos quanto a texto, links, IDs e blocos de código. O bloco G saiu com 0 após formatar, na criação dos scripts e no passo 10 antes deste registro. A primeira checagem com o handoff no índice também saiu com 123, só em `docs/progress.md`, e bloqueou o commit até a formatação.
    - A leitura inicial ampla do handoff exibiu endereços permitidos no retorno da ferramenta. Leituras seguintes ocultaram os valores.
    - A revisão automática de permissões interrompeu a primeira tentativa do passo final por limite de uso, antes de o comando executar. Na retomada, a branch e o HEAD correspondiam ao handoff, sem remote. `history`, `index` e `identity` saíram com 0, e as alterações pendentes correspondiam aos arquivos do passo 10.
- Último commit verde: `cc171fd3a5dab4cc25f3aa7a9ed6a67c89603abe`, antes do commit final.
- Pendências, riscos e limitações: bloco F e sua evidência no HEAD final, conferência manual do EditorConfig pelo Rodrigo, inspeção independente e aprovação. A checagem de higiene cobre padrões conhecidos e tem os limites registrados na nota técnica. Publicação, secret scanning, push protection e 1.3 dependem de autorização remota.
- Próxima ação recomendada: após o commit final, executar o bloco F e anexar o resultado com o hash ao `worker_done`. O tech lead encaminha a inspeção e o Rodrigo confere a configuração do editor.
- Estado: em andamento.

### Inspeção da 1.1 — correção 1 de 2

- Data: 27/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.1, achados R11-01 a R11-09.
- Branch e commit: `etapa/1.1-repositorio-e-padroes`, base verificada `eaac40aac72cf1daf63625e913c62b13185efc3b`.
- Objetivo e critérios de aceitação: corrigir os nove achados aceitos pelo tech lead. A prova final usa instalação congelada e checagem de formatação com a entrada padrão fechada no clone do novo HEAD. Um arquivo rastreado fora do padrão precisa ser reprovado.
- Alterações realizadas: checagem e escrita de formatação a partir do índice, nomes de autor e committer na higiene, detecção de NUL e BOM UTF-16 em arquivos não binários, padrões de chave privada e token com casos novos, exclusões locais em qualquer profundidade e guias atualizados.
- Arquivos relevantes: `scripts/format-check.sh`, `scripts/check-hygiene.sh`, `scripts/check-hygiene-test.sh`, `package.json`, `.gitignore`, `AGENTS.md`, `CLAUDE.md`, `README.md` e a nota final da [ordem 1.1](work-orders/1.1.md).
- Decisões e ADRs: a inspeção de Claude Sonnet 5.5 medium retornou REVISE e os nove achados foram aceitos pelo tech lead. A ordem original recebeu somente uma nota final. Sem alteração de ADR ou dependência.
- Documento técnico: [1.1 — Repositório e padrões](technical/1.1-repositorio-e-padroes.md).
- Worker e revisor: a ordem pede Codex GPT-6.2 Sol medium para o worker. O processo e o despacho desta rodada não informaram o modelo e o esforço observados de forma verificável. Revisor Claude Code Sonnet 5.5 medium, conforme o despacho. Nova inspeção pendente.
- Comandos de validação e resultados reais antes do commit de correção:
    - `bash -n` nos três scripts saiu com 0. O autoteste revisado expôs as lacunas no script anterior e saiu com 0 após as correções, com 29 casos e `autoteste: ok`. A fixture usa nome de arquivo válido no Windows e força a adição dos arquivos locais para isolar as regras de ignore da máquina.
    - `pnpm install --frozen-lockfile` saiu com 0. `pnpm format` com caminhos explícitos e `pnpm format:check < /dev/null` sobre o índice preparado saíram com 0.
    - `git diff --cached --check` saiu com 0. `git check-ignore --no-index -v` confirmou as duas exclusões aninhadas da regra local.
- Último commit verde antes da correção: `eaac40aac72cf1daf63625e913c62b13185efc3b`.
- Pendências, riscos e limitações: o bloco F revisado tem evidência fora do commit, vinculada ao novo HEAD. A formatação exige que a árvore de trabalho coincida com o índice. Ficam pendentes nova inspeção, conferência manual do EditorConfig e aprovação.
- Próxima ação recomendada: rodar C, D e F e encaminhar as evidências ao tech lead para nova inspeção.
- Estado: em andamento.

- Aprovação (27/11/2026): o Rodrigo aprovou a 1.1 no HEAD 3972ca0, depois da reinspeção APPROVED do Claude Sonnet 5.5 medium. A conferência manual do EditorConfig, com tab de largura 4 em .ts e .md, foi confirmada pelo Rodrigo. Os 4 achados baixos (R12-01 a R12-04) entram como pré-trabalho da 1.2. A publicação no GitHub fica para depois da 1.3 (CI). Estado: concluído e validado.

## Próxima sessão — ponto de retomada (08/12/2026, após a 2.5b)

- Estado: as etapas 0 e 1 e as subetapas 2.1a, 2.1b1, 2.1b2, 2.1c, 2.2a1, 2.2a2, 2.2b, 2.3a, 2.3b, 2.4a, 2.4b, 2.5a e 2.5b estão concluídas e validadas. A `main` está publicada em <https://github.com/RodrigoGedam/flowops>.
- **Roteamento original retomado em 06/12/2026**, com o reset da cota do Codex. O roteamento só com o Claude terminou.
    - O Codex revisa as ordens pelo runner `review`.
    - Cada subetapa segue o roteamento do backlog. Na 2.5c, a Sonnet 5.5 high constrói, e o GPT-6.2 Sol high inspeciona pelo runner `inspect --builder claude`.
- O `packages/workflow-engine` deixou de ser exclusivo do Codex depois da 2.2b.
- Próxima ação: o tech lead levanta as decisões da **2.5c — Worker e histórico** com o Rodrigo e escreve a ordem.
- Avisos da 2.3a à 2.5b para as próximas ordens:
    - o input JSON `null` é diferente do `NULL` do SQL. A 2.4a (disparo) já o preserva; a 3.4b (reprocessamento) precisa preservá-lo e testá-lo;
    - os testes não limpam o banco com `TRUNCATE`; usam rollback ou um banco novo;
    - operações com transação usam o `inReadCommitted` (`packages/database/src/operations/workflow-lock.ts`), e não o `db.transaction` do Drizzle 0.45.4, que não devolve a conexão ao pool se o `BEGIN` falhar;
    - toda gravação de versão passa pelas operações da 2.3b, porque o número depende da trava do workflow;
    - a 2.5c grava todo resultado pelo `recordStepResult` (2.5b). Uma exceção dele é defeito ou falha do banco: não vira `step_internal_error`. O worker para o heartbeat e deixa o lease vencer, para a recaptura. Depois de uma queda no `COMMIT`, repetir a chamada é seguro;
    - a 2.5c guarda `jobId` e `leaseToken` da captura e abandona o resultado, com `cancel()`, quando o heartbeat responde `lease_lost`. Lê a flag e decide `faultInjectionEnabled` antes do `startStep`, e espera o `ended` para liberar a vaga de concorrência e para encerrar o processo;
    - o resultado `canceled` do executor (2.5a) nunca é gravado;
    - a 2.6a registra só o `safeErrorCode` de uma falha do banco, valida o formato UUID dos IDs antes de chamar as operações e traduz as recusas para 404, 409, 413 e 422.
- API atual do motor:
    - `readJson` e `readJsonBytes` (2.1a);
    - `validateGraph`, que cobre as fases 1 a 5; só o sucesso dele autoriza publicar (2.1c);
    - `checkInputContent`, para P10 e P11 (2.1b2);
    - `prepareInput`, com o tamanho (P07) e depois o conteúdo do input do disparo (2.4a);
    - `resolvePath` e `evaluateCondition`, puras e sobre `JsonValue` (2.2a1);
    - `executeStep` e `isRetryableStepError`, puras, com as checagens T09, T06 e T08 e a cópia da saída (2.2a2);
    - `transitionExecution`, `transitionStep`, `createExecutionPlan`, `planStepSuccess`, `planTerminalFailure` e `decideRetry`, puras (2.2b).
- Para revisar pelo mesmo provedor, caso o roteamento só com o Claude volte, use `claude -p` com `--tools "Read,Grep,Glob"`. O runner recusa esse tipo de revisão.

- Worker Codex no Orca (lições da 2.1a):
    - **Sandbox:** o sandbox do Codex não acha o pnpm standalone (saída 127) nem escreve nos metadados do worktree (`git add` com saída 128). O Rodrigo autorizou, só no terminal do worker, rodar fora do sandbox o pnpm das provas, o `git add`, os commits locais e o clone de prova. O tech lead não pode conceder essa liberação; ela é do Rodrigo, a cada subetapa.
    - **Hooks:** um terminal novo do Codex pode parar na tela "Hooks need review". O Rodrigo confiou nos hooks abrindo o `codex` uma vez no worktree. Se a tela voltar, peça ao Rodrigo antes de despachar.
    - **Cota:** a janela de 5 horas do Codex Plus acabou no meio da 2.1b1. A worker retomou sozinha depois do reset, sem perder o estado. Confira a cota no rodapé do terminal antes de despachar.
    - **Despacho:** `worker-start --retry-of` reabriu o Codex na pasta principal, com outro modelo. Despache sempre com `--worktree`, `--model` e `--effort` explícitos, e confira o rodapé do terminal (pasta e modelo). Se a tarefa não for entregue (`turn_start_unobserved` com o prompt vazio), mande-a com `orchestration send`.
    - **Coordenação:** depois de uma sessão nova do tech lead, rode `orca orchestration run-use --id run_46a9dfc0c084` antes de despachar.
- Backlog baixo pendente:
    - FLOW-15A-04 e 15 a 17 (banco);
    - FLOW-15B-12 a 16 (API);
    - FLOW-23B-OBS-IDLE-END (teste de `database.integration.test.ts`: conferir o retorno do `pg_terminate_backend`, dar prazo à espera pelo `end` e restaurar o mock mesmo se o pool não fechar);
    - FLOW-25A-07 e FLOW-25A-08, na próxima mudança em `apps/worker/src/executor/executor.dist.test.ts` (07: no teste de 10 s reais, confirmar que a thread entrou no laço e contar os tiques desde esse aviso, emitido na primeira iteração. 08: fazer a espera pelo `ended` e a limpeza caberem no timeout de 30 s do Vitest);
    - FLOW-25A-09, para a 2.5c (README do worker e nota técnica da 2.5a: os 128 MB limitam só a geração antiga do heap do V8; memória externa fica fora, e `--max-old-space-size` no processo pode mudar o valor efetivo).
- Ambiente (Windows):
    - use o pnpm standalone (`/c/Users/Rodrigo/AppData/Local/pnpm/bin`);
    - o Docker Desktop precisa estar aberto. Use projetos Compose isolados (`-p`), e só eles podem receber `down -v`;
    - a memória é curta: confira a memória livre e rode as provas em primeiro plano, uma por vez, com `VITEST_MAX_WORKERS=2`;
    - um clone sob `node_modules` gera caminhos longos demais para apagar; remova com `rd /s /q \\?\<caminho>`.
- Integração: fast-forward local e push autorizado, nunca o botão de merge do GitHub. A branch remota é apagada depois da integração.
- Limites: no máximo 2 rodadas de correção por worker; uma rodada extra só por decisão do Rodrigo. Nas rodadas finais, o escopo fica fechado: um achado novo só reabre a correção se for alto.

## 1.2 — TypeScript, lint e testes

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.2.
- Branch e commit: `etapa/1.2-typescript-lint-testes`, base `910ab9d`. Pré-trabalho em `eb1321f8439b884fba5f7bd223687360eb64a8dd` e toolchain em `82592ad5f3efa5e060b85ceee0c5d389ac009c85`. O commit de documentação é o que introduz este registro.
- Objetivo e critérios de aceitação: fechar R12-01 a R12-04, exercitar as verificações da raiz com o canário e provar os cinco diagnósticos em alterações temporárias, conforme a [ordem 1.2](work-orders/1.2.md).
- Alterações realizadas: formatação com execução de todos os lotes e maior código de saída, regressões nos autotestes, exigência de `git commit -F` e instalação das ferramentas com versões exatas. Configurações e pacote canário acrescentados.
- Arquivos relevantes: `scripts/format-check.sh`, `scripts/check-hygiene-test.sh`, `AGENTS.md`, `package.json`, `pnpm-lock.yaml`, `tsconfig.base.json`, `tsconfig.json`, `eslint.config.js`, `vitest.config.ts` e `packages/toolchain-canary/`.
- Decisões e ADRs: ESM `NodeNext`, referências de projeto e lint com tipos. O Prettier continua responsável pela formatação conforme o ADR 0007. A resolução mantém a política de idade do pnpm e fixa o ESLint em 10.15.0.
- Documento técnico: [1.2 — TypeScript, lint e testes](technical/1.2-typescript-lint-testes.md), listado no [índice técnico](technical/README.md).
- Worker e revisor: Codex GPT-6.2 Sol medium solicitado e observado nos metadados desta sessão (`gpt-6.2-sol`, `medium`). Claude Code Sonnet 5.5 medium solicitado para a inspeção independente, com observação pendente.
- Comandos de validação e resultados reais:
    - Na base, `history` saiu com 0. O primeiro `pnpm install --frozen-lockfile` saiu com 1 por bloqueio do cache e a repetição autorizada saiu com 0. O `git add` inicial saiu com 128 por bloqueio do índice no Git compartilhado. Instalações e escritas Git restritas à 1.2 tiveram autorização de elevação pelo Orca.
    - `bash -n` nos scripts alterados passou. O autoteste reproduziu a interrupção após o primeiro lote (1), depois passou com 39 casos e `autoteste: ok` (0).
    - Para os dois primeiros commits, `git diff --cached --check`, `pnpm format:check`, `index`, `identity`, `message` e o `history` pós-commit saíram com 0. Lint, tipos, teste e build saíram com 0 antes do commit da toolchain.
    - Erros propositais restaurados, todos com código 1. Lint rejeitou `any` explícito, tipos rejeitaram uma atribuição no teste com TS2322, Vitest reportou a expectativa errada, build rejeitou um retorno incompatível com TS2322 e Prettier apontou o README do canário no índice.
    - O sandbox bloqueou a leitura de dependências ligadas ao cache. A instalação por cópia resolveu a leitura. As verificações locais usaram a opção de sessão `verify-deps-before-run=false` para evitar uma tentativa implícita de instalação após a instalação explícita. Nenhuma configuração do projeto foi alterada para essa opção.
- Último commit verde antes deste registro: `82592ad5f3efa5e060b85ceee0c5d389ac009c85`.
- Pendências, riscos e limitações: a prova do clone limpo e a higiene pós-commit da documentação ficam vinculadas ao hash final na mensagem de conclusão do Orca. A inspeção independente e a aprovação do Rodrigo ainda estão pendentes. Uma leitura inicial dos scripts exibiu endereços já presentes no repositório. As saídas seguintes foram redigidas.
- Próxima ação recomendada: após a prova no clone, o tech lead encaminha o hash e os resultados para a inspeção independente. O Rodrigo valida e decide sobre a integração.
- Estado: em andamento.

### Inspeção da 1.2 — correção 1 de 2

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.2, achados I12-01 a I12-05.
- Branch e commit: `etapa/1.2-typescript-lint-testes`, base `b691a21e1b61948270602c63cd0a8f73f0ef6582`. Correção em `999f4bd628f1197534e4bae315257f33ef0b6b83`.
- Objetivo e critérios de aceitação: verificar referências em um segundo projeto composto com e sem erro, antes e depois do build, conferir o maior código dos lotes do Prettier e melhorar a documentação e os comentários do canário.
- Alterações realizadas: `typecheck` passou a usar `tsc -b` para os pacotes e `tsc -p tsconfig.tools.json` para a configuração do ESLint. O substituto do Prettier emite um marcador e devolve 1 e depois 2 no caso de múltiplos lotes. O teste confere a ordem. O canário recebeu comentários sobre a extensão do import ESM e seu prazo de remoção.
- Arquivos relevantes: `package.json`, `tsconfig.tools.json`, `scripts/check-hygiene-test.sh`, `packages/toolchain-canary/src/index.ts` e `packages/toolchain-canary/src/index.test.ts`.
- Decisões e ADRs: a inspeção de Claude Sonnet 5.5 medium retornou REVISE e o tech lead aceitou os cinco achados. Usar emissão nas referências resolve o TS6310 e preserva as saídas do build. O ADR 0007 continua aplicável, sem alteração.
- Documento técnico: [1.2 — TypeScript, lint e testes](technical/1.2-typescript-lint-testes.md), com alternativas, direção de dependências, extensões cobertas e a limitação da configuração do Vitest.
- Worker e revisor: Codex GPT-6.2 Sol medium, observado nos metadados da sessão. Claude Sonnet 5.5 medium observado no resultado da inspeção encaminhado pelo tech lead.
- Comandos de validação e resultados reais:
    - A prova inicial de `pnpm install --frozen-lockfile` e `history` saiu com 0. `bash -n scripts/check-hygiene-test.sh` saiu com 0 e o autoteste passou com 39 casos e `autoteste: ok`.
    - `pnpm typecheck` saiu com 0. Um valor numérico inserido na lista `files` de `eslint.config.js` produziu TS2322 e código 2 antes da restauração. A tentativa de incluir `vitest.config.ts` no projeto de verificação produziu TS2688 e TS2591 nas declarações das dependências por falta dos tipos do Node.js.
    - No clone limpo de `999f4bd628f1197534e4bae315257f33ef0b6b83`, a instalação congelada, `format:check`, `lint`, `typecheck`, `test`, `build` e o autoteste de 39 casos saíram com 0. O build gerou JavaScript e declarações. Os cinco erros propositais de aceite deram 1 e foram restaurados.
    - Um segundo projeto composto temporário referenciou o canário. O controle com `tsc -b --noEmit` deu TS6310 (2). Após limpar as saídas, `typecheck` passou com o código válido (0) e rejeitou o argumento de tipo errado com TS2345 (2). Depois de `build` (0), o código válido passou (0) e o mesmo argumento deu TS2345 (1).
    - No commit da correção, `index`, `identity` e `message` antes de `git commit -F` e `history` depois saíram com 0. As instalações e as escritas Git da rodada seguem as autorizações anteriores de elevação. Os comprovantes do HEAD com este registro ficam no relatório de conclusão do Orca.
- Último commit verde antes deste registro: `999f4bd628f1197534e4bae315257f33ef0b6b83`.
- Pendências, riscos e limitações: `typecheck` emite as saídas dos pacotes. A configuração do Vitest segue verificada por lint tipado e carregada na execução dos testes. A reinspeção e a aprovação do Rodrigo continuam pendentes.
- Próxima ação recomendada: conferir as evidências do clone no Orca e encaminhar o diff para reinspeção.
- Estado: em andamento.

### Reinspeção da 1.2 — correção 2 de 2

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.2, achados I12R-01 e I12R-02.
- Branch e commit: `etapa/1.2-typescript-lint-testes`, base `69e5fe42cf00b1d28c4c2144a1903479e3b12cd7`. O commit da rodada introduz este registro.
- Objetivo e critérios de aceitação: o autoteste precisa exigir o maior código entre três lotes e rejeitar as duas mutações de agregação. A nota técnica precisa expor a lacuna de checagem do Vitest.
- Alterações realizadas: 130 arquivos geram três lotes. O substituto retorna `1, 2, 1`. O cenário exige código 2 e confere a sequência inteira de chamadas.
- Arquivos relevantes: `scripts/check-hygiene-test.sh` e `docs/technical/1.2-typescript-lint-testes.md`.
- Decisões e ADRs: o tech lead aceitou os dois achados da reinspeção. A inclusão dos tipos do Node.js continua para uma subetapa posterior, provavelmente a 1.5.
- Documento técnico: [1.2 — TypeScript, lint e testes](technical/1.2-typescript-lint-testes.md), com a limitação explícita dos três comandos para `vitest.config.ts`.
- Worker e revisor: Codex GPT-6.2 Sol medium, observado nos metadados da sessão. A ordem prevê Claude Sonnet 5.5 medium para revisão. O despacho trouxe o resultado REVISE da reinspeção. Os metadados dessa execução estão pendentes.
- Comandos de validação e resultados reais:
    - `pnpm install --frozen-lockfile` e a higiene `history` na base saíram com 0.
    - `bash -n` nos scripts saiu com 0. O autoteste original saiu com 0 e 39 casos aprovados. Nas cópias descartáveis de `format-check.sh`, as mutações “primeiro código vence” e “último código vence” fizeram o autoteste sair com 1 em cada caso. A sequência `1, 2, 1` passou nas duas cópias e o único cenário reprovado foi o do maior código, que recebeu 1 em vez de 2. As mutações ficaram restritas às cópias e foram descartadas.
    - A troca temporária de `include` por `incldue` em `vitest.config.ts` saiu com 0 em `typecheck`, `lint` e `test`. O Vitest executou dois testes. O arquivo foi restaurado.
    - A higiene do commit e a verificação do clone do HEAD ficam vinculadas ao hash no relatório de conclusão do Orca.
- Último commit verde antes deste registro: `69e5fe42cf00b1d28c4c2144a1903479e3b12cd7`.
- Pendências, riscos e limitações: a checagem de tipos de `vitest.config.ts` depende da futura inclusão dos tipos do Node.js. A rodada aguarda a decisão do Rodrigo.
- Próxima ação recomendada: encaminhar o hash e os resultados da última rodada ao Rodrigo para validação e decisão.
- Estado: em andamento.

### 1.2 — Registro do tech lead após a rodada 2 (28/11/2026)

- HEAD da rodada 2: `3634a0c`. O worker atingiu o limite de uso do Codex depois do commit e antes do `worker_done`, então o relatório de conclusão do Orca não existe para esta rodada.
- Evidências obtidas pelo tech lead (Claude Opus 5.5):
    - Clone descartável de `3634a0c`: `install`, `format:check`, `lint`, `typecheck`, `test`, `build`, o autoteste (39 casos) e `history` saíram com 0.
    - Mutações temporárias no `format-check.sh` (sem commit): com "último vence", o autoteste saiu com 1; com "primeiro vence", também saiu com 1; com o script original, saiu com 0.
    - Higiene de `3634a0c`, verificada depois do commit: `index` sobre a árvore limpa (igual ao HEAD) saiu com 0, `message` sobre a mensagem do commit saiu com 0 e `history` saiu com 0. A execução de `index`, `identity` e `message` antes do commit não foi comprovada. A identidade de autor e de committer está coberta pelo `history`.
- Reinspeção curta (Claude Sonnet 5.5 medium, sessão nova): APPROVED. Os achados baixos R2R-01 (este registro) e R2R-02 (efeito de um `include` inválido na nota técnica) foram aplicados pelo tech lead.
- Estado: aguardando aprovação do Rodrigo e autorização do merge em fast-forward na `main`.

### 1.3 — CI inicial (parte A)

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.3, parte A, correção rodada 1 de 2.
- Branch e commit: `etapa/1.3-ci-inicial`, base `2784547`; primeiro commit `ca378d216c9df7aa0ed36df0a9141e910594cfd7`; HEAD final é o segundo commit desta rodada, com hash reportado pelo worker_done (não é autorreferenciado no próprio handoff).
- Objetivo e critérios de aceitação: corrigir os nove achados I13-01 a I13-09 aceitos pelo tech lead e pelo Rodrigo, mantendo exatamente dois commits locais e sem publicar a branch.
- Alterações realizadas: assunto do primeiro commit sem BOM; corrigidos workflow, nota técnica e handoff. Checkout desativa `persist-credentials`. A nota documenta trade-offs, reprodução e limitações. O handoff registra a lacuna de validação de BOM em `message` e `history`, para ordem futura.
- Arquivos relevantes: `.github/workflows/ci.yml`, `AGENTS.md`, `docs/technical/1.3-ci-inicial.md`, `docs/technical/README.md` e este handoff.
- Decisões e ADRs: `identity` valida a identidade configurada no ambiente de quem cria o commit, não no runner; `history` reprovaria o committer do merge sintético do PR. A integração na `main` será fast-forward local seguido de push autorizado; não usar merge/squash do GitHub, pois seu committer faria `history` sair com 1. Sem novo ADR.
- Documento técnico (docs/technical/): [1.3 — CI inicial](technical/1.3-ci-inicial.md), conforme a ordem e o plano §9.
- Worker e revisor (modelo/esforço pedido e observado): ordem roteia Codex GPT-6 Luna medium; metadado de modelo/esforço observado não foi exposto ao worker. Inspeção nova por Claude Sonnet 5.5 medium: REVISE, nove achados aceitos pelo tech lead e pelo Rodrigo em 28/11/2026; esta é a rodada 1 de correção.
- Comandos de validação e resultados reais: após o commit original `c5a499f`, o tech lead provou num clone limpo os sete passos (`pnpm install --frozen-lockfile`, `bash scripts/check-hygiene.sh index`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`) e `history`, todos com 0. Após o worker_done, o tech lead repetirá os sete passos e `history` no clone limpo do HEAD desta rodada e registrará o hash. `pnpm format:check` completo nesta rodada saiu com 0 no Git Bash usando pnpm standalone 12.21.0. A higiene do primeiro commit (`index`, `identity`, `message` antes e `history` depois) saiu com 0. As releases oficiais conferidas: checkout v7.0.1, SHA `3d3c42e5aac5ba805825da76410c181273ba90b1`; pnpm/action-setup v6.1.1, SHA `73e46992e05b19abd31f2f3c20e0e7370d762115`; setup-node v7.1.0, SHA `949feb2413d6458794dcd2491c4babbbce0c15c1`. `pnpm/action-setup` v6.1.1 conferido na página oficial da [release](https://github.com/pnpm/action-setup/releases/tag/v6.1.1) e na página do [commit](https://github.com/pnpm/action-setup/commit/73e46992e05b19abd31f2f3c20e0e7370d762115). O store do pnpm e o `.git` compartilhado exigiram elevação; `writable_roots` não bastou.
- Último commit verde (ponto de retomada): `c5a499f` foi o último HEAD provado com os sete passos e `history` em clone limpo; o HEAD refeito aguarda nova prova do tech lead.
- Pendências, riscos e limitações: não alterar `scripts/check-hygiene.sh` nesta rodada. Uma ordem futura deve tratar a ausência de rejeição de BOM inicial por `message` e `history`. O pnpm shim `corepack` no Git Bash divide caminhos com espaço; usar o pnpm standalone. Até a parte B o workflow não rodou no GitHub Actions. Continuam pendentes a prova limpa do HEAD desta rodada, reinspeção independente, fast-forward local e push autorizado, sem merge pelo GitHub.
- Próxima ação recomendada: concluir os dois commits sem BOM e entregar ao tech lead para prova dos sete passos e `history` em clone limpo, registrando o hash, e reinspeção independente.
- Estado: em andamento.

### 1.3 — Registro do tech lead após a rodada 1 (28/11/2026)

- HEAD da rodada 1: `604f6f2` (commits `ca378d2` e `604f6f2`, refeitos a partir de `2784547` com a autorização do Rodrigo em 28/11/2026). Os commits anteriores `81b00be` e `c5a499f` foram descartados; não retome deles.
- Evidências obtidas pelo tech lead (Claude Opus 5.5):
    - Clone descartável de `604f6f2`, no Git Bash: `pnpm install --frozen-lockfile`, `bash scripts/check-hygiene.sh index`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build`, nesta ordem, e `history` saíram com 0.
    - `git log --format=%s 2784547..HEAD | od -c` não mostra BOM nos assuntos.
    - SHAs das actions conferidos via API do GitHub: checkout v7.0.1, pnpm/action-setup v6.1.1 e setup-node v7.1.0 correspondem aos fixados no workflow.
    - Higiene do segundo commit da rodada: o worker relatou `index`, `identity` e `message` antes e `history` depois com 0 nos dois commits; o `history` sobre o HEAD foi confirmado pelo tech lead no clone.
- Reinspeção curta (Claude Sonnet 5.5 medium, sessão nova): APPROVED. Os achados baixos I13R-01 (este registro), I13R-02 (trade-offs de SHA × tag e de `cancel-in-progress` na nota) e I13R-03 (pré-condição do `format:check` na reprodução) foram aplicados pelo tech lead.
- Decisão do Rodrigo (28/11/2026): integrar na `main` por fast-forward local seguido de push autorizado, sem o botão de merge do GitHub.
- Último commit verde: o commit deste registro, sobre `604f6f2`.
- Próxima ação: parte B (registrada abaixo).
- Estado: em andamento.

### 1.3 — Parte B: publicação e prova no GitHub (28/11/2026)

- Executada pelo tech lead (Claude Opus 5.5), com a autorização do Rodrigo em 28/11/2026 e o `gh` dele, depois de `gh auth refresh -s workflow`.
- Antes do push: `history` e `index` saíram com 0 na `main` (`2784547`) e na `etapa/1.3-ci-inicial` (`fead724`).
- Repositório: <https://github.com/RodrigoGedam/flowops>, público, criado sem README, licença nem `.gitignore` gerados. Secret scanning e push protection: `enabled` (lidos de `security_and_analysis` pela API).
- Push: `main` e `etapa/1.3-ci-inicial`. As branches `etapa/1.1-*` e `etapa/1.2-*` não subiram.
- PR verde: [#1 — 1.3 — CI inicial](https://github.com/RodrigoGedam/flowops/pull/1). `gh pr checks 1`: `verify` pass (28 s). O runner usou pnpm 12.21.0 lido do `packageManager`.
- PR vermelho: [#2](https://github.com/RodrigoGedam/flowops/pull/2), rascunho, da branch descartável `tmp/1.3-ci-red`. O commit `0ce0505` acrescentou um arquivo TS fora do padrão e passou por `index`, `identity`, `message` e `history`. `gh pr checks 2`: `verify` fail (16 s). `Check formatting` falhou; install e higiene passaram; lint, typecheck, test e build foram pulados. O PR foi fechado sem merge e as branches remota e local foram apagadas.
- Pendente: aprovação do Rodrigo e integração por fast-forward local da `main` seguido de push autorizado, sem o botão de merge do GitHub. Depois disso, o push na `main` dispara o CI de `push`.
- Estado: em andamento, aguardando a aprovação do Rodrigo.

### 1.3 — Integração (28/11/2026)

- O Rodrigo aprovou a 1.3 em 28/11/2026. A `main` foi avançada em fast-forward até `f5e1de6`, com `history` e `index` saindo com 0 antes do push, e a `main` foi publicada. O PR #1 ficou como merged e o CI de push na `main` passou. O worktree `FlowOps-1.3` foi removido.
- Estado: concluído e validado.
- Próxima ação: a 1.4 ([ordem](work-orders/1.4.md), aprovada em 28/11/2026).

## 1.4 — Banco local e migrations

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.4.
- Branch e commit: `etapa/1.4-banco-e-migrations`, base `33368b8`. Commits `84c3926` (isenção na higiene), `535ee5b` (banco e pacote), `2b846bc` (testes de integração) e `ab33f3e` (CI). O commit de documentação é o que introduz este registro.
- Objetivo e critérios de aceitação: PostgreSQL local pelo Compose, `packages/database` com Drizzle, migration mínima, helper de Testcontainers e CI, conforme a [ordem 1.4](work-orders/1.4.md).
- Alterações realizadas: Compose e `.env.example`; pacote `@flowops/database` com migration `0000_create_database_canary`, `db:migrate`, `db:check` e helper em `./testing`; teste de integração com três casos; passo `db:check` e job `integration` no CI; documentação.
- Arquivos relevantes: `docker-compose.yml`, `.env.example`, `packages/database/`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.prettierignore`, `tsconfig.json`, `tsconfig.tools.json`, `eslint.config.js`, `vitest.config.ts`, `vitest.integration.config.ts`, `.github/workflows/ci.yml`, `AGENTS.md`, `scripts/check-hygiene.sh` e `scripts/check-hygiene-test.sh`.
- Decisões e ADRs: as da ordem, sem ADR novo. Versões e trade-offs na nota técnica.
- Documento técnico (docs/technical/): [1.4 — Banco local e migrations](technical/1.4-banco-e-migrations.md).
- Worker e revisor (modelo/esforço pedido e observado): pedido Claude Sonnet 5.5 medium; observado `claude-sonnet-5-5`, com `CLAUDE_EFFORT=medium` no ambiente da sessão. Inspetor previsto: Codex GPT-6.2 Sol medium, ainda não executado.
- Desvios da ordem:
    - Docker: `docker version` saiu com 1 nas pré-condições. Perguntei ao tech lead; o Orca respondeu que o coordenador havia parado e mandou decidir, e iniciei o Docker Desktop antes de chegar a resposta seguinte (o Rodrigo também o abriu). Quatro contêineres Supabase de outro projeto subiram junto por política de reinício. Não foram alterados nem removidos.
    - Autorizados pelo tech lead: `allowBuilds` com quatro pacotes em `false` no `pnpm-workspace.yaml`; `packages/database/migrations/` no `.prettierignore`; `skipLibCheck` só no `tsconfig.json` do pacote; `src/migrate-cli.ts` e `src/check-migrations.ts`; `@types/node` também nas dependências de desenvolvimento da raiz.
    - Higiene: `index` saiu com 1 por um e-mail público no campo `deprecated` do lockfile. Propus um override do `glob`; o Orca informou que o coordenador havia parado e mandou decidir, e apliquei o override só na pasta de trabalho. Chegou então a escolha do Rodrigo pela isenção do lockfile da raiz; o override foi desfeito, sem entrar em commit. A isenção alterou `check-hygiene.sh`, o que a ordem original proibia.
- Comandos de validação e resultados reais:
    - Pré-condições na base: `pnpm install --frozen-lockfile` 0, `history` 0, `docker version` 1 e, com o Docker ativo, 0.
    - Autoteste da higiene com os casos novos e o script antigo: 1, falhando em "e-mail no lockfile da raiz". Com o script novo: 0, 43 casos. Clone limpo de `84c3926`: instalação, `index`, `format:check`, `lint`, `typecheck`, `test`, `build` e autoteste saíram com 0.
    - Antes de cada um dos quatro commits acima, `index`, `identity` e `message` saíram com 0; depois, `history` saiu com 0. As mensagens começam sem BOM.
    - Aceite 1, clone limpo de `ab33f3e8167560270b0e9f2e280d87b4446e496b`: `pnpm install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (1 teste), `build`, `db:check`, autoteste, `history`, `docker compose -p flowops-proof-1-4 up -d --wait`, `db:migrate` duas vezes e `test:integration` (3 testes) saíram com 0. A tabela de controle tinha 1 migration após as duas execuções. A `DATABASE_URL` veio do `.env` copiado do modelo.
    - Aceite 2: coberto pelos três testes de integração.
    - Aceite 3, no mesmo clone, com cada alteração desfeita sem commit: `db:check` com coluna nova sem migration, 1 e 1 na repetição, sem alterar `migrations/` do repositório; com coluna renomeada, 1; com snapshot de versão não suportada no índice, 1; depois de restaurar, 0. `test:integration` esperando UUID versão 4, 1; restaurado, 0. `db:migrate` sem `.env` nem `DATABASE_URL`, 1, com mensagem clara e sem URL.
    - `docker compose -p flowops-proof-1-4 down -v` saiu com 0, sem contêiner nem volume do projeto de prova restantes.
    - Limitação reproduzida: SQL de migration editado à mão passa no `db:check` (0).
    - Não executados: aceite 4 (`gh pr checks`), por depender de push e PR; `pnpm audit`.
- Último commit verde (ponto de retomada): `ab33f3e`.
- Pendências, riscos e limitações: ver a nota técnica. Remover a tabela canária na 2.3a. O CI desta subetapa não rodou no GitHub. A prova do clone limpo do HEAD com este registro vai no relatório de conclusão do Orca.
- Próxima ação recomendada: o tech lead roda as provas num clone descartável, despacha a inspeção do Codex e, com autorização do Rodrigo, publica a branch e abre o PR.
- Estado: em andamento.

### 1.4 — Inspeção e correção, rodada 1 de 2

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.4, achados FLOW-14-01 a FLOW-14-06.
- Branch e commit: `etapa/1.4-banco-e-migrations`, base `cbbfaa6`. Correções em `1da5cae` (01, 02, 04, 05 e 06) e `04abddc` (03). O commit de documentação é o que introduz este registro.
- Objetivo e critérios de aceitação: a inspeção do Codex retornou REVISE com seis achados, todos aceitos pelo tech lead e pelo Rodrigo em 28/11/2026. Mantidos o `db:check` e a isenção da higiene, que a inspeção confirmou.
- Alterações realizadas:
    - 01: teste de integração que compara o catálogo do banco migrado com o `schema.ts`.
    - 02: validação do histórico antes de migrar, com datas do journal estritamente crescentes.
    - 03: porta de teste só em `127.0.0.1` e senha aleatória por contêiner.
    - 04: validação da `DATABASE_URL` no `db:migrate`.
    - 05: `pg_advisory_lock` numa conexão dedicada, durante a validação e a aplicação.
    - 06: listener de `error` no pool, com diagnóstico só com o código.
- Arquivos relevantes: `packages/database/src/` (`client.ts`, `migrate.ts`, `migrate-cli.ts`, `database-url.ts`, `testing/` e os testes), `packages/database/README.md` e a nota técnica.
- Decisões e ADRs: sem ADR novo. O tech lead autorizou sobrescrever membros `protected` do Testcontainers, porque a API pública não aceita `HostIp`, e decidiu manter o Ryuk ativo.
- Documento técnico (docs/technical/): [1.4 — Banco local e migrations](technical/1.4-banco-e-migrations.md).
- Worker e revisor (modelo/esforço pedido e observado): worker pedido Claude Sonnet 5.5 medium (ordem 1.4); observado `claude-sonnet-5-5`, com `CLAUDE_EFFORT=medium` no ambiente da sessão. Inspetor pedido Codex GPT-6.2 Sol medium; o modelo observado dele não foi informado ao worker.
- Prova do HEAD anterior, feita pelo tech lead num clone limpo de `cbbfaa6` (o HEAD final da entrega inicial, e não `ab33f3e`), conforme repassada ao worker: os sete passos, `db:check`, o autoteste e `history` saíram com 0; `compose up --wait` no projeto isolado, `db:migrate` duas vezes, `test:integration` (3 de 3) e `down -v` também.
- Comandos de validação e resultados reais:
    - Antes dos commits `1da5cae` e `04abddc`, `index`, `identity` e `message` saíram com 0; depois, `history` saiu com 0.
    - Clone limpo de `04abddc21d3f7cea113b7e65e01ab54b70fd1e50`: `install`, `index`, `format:check`, `lint`, `typecheck`, `test` (11), `build`, `db:check`, autoteste (43 casos), `history`, `up -d --wait` no projeto `flowops-proof-1-4`, `db:migrate` duas vezes e `test:integration` (14) saíram com 0.
    - Erros propositais no mesmo clone, desfeitos sem commit. 01: coluna anulável editada à mão no SQL, `db:check` 0 e `test:integration` 1. 02: `db:migrate` com hash alterado, 1; com journal fora de ordem, 1, sem criar a tabela; sem a validação no código, `test:integration` 1 (4 falhas). 03: com o contêiner padrão, `test:integration` 1. 04: `db:migrate` sem URL e com texto que não é URL, outro esquema, sem host e sem banco, 1 em cada, sem imprimir o valor. 06: sem o listener, `test` 1 e `test:integration` 1.
    - 05: com a trava segurada por uma sessão `psql` por 12 segundos, `db:migrate` esperou e saiu com 0; sem o pedido da trava no código, `test:integration` 1 (2 falhas).
    - Repetidos do aceite 3: `db:check` com drift, 1 duas vezes; com renomeação, 1; com snapshot não suportado, 1. `test:integration` com expectativa errada, 1. Depois de restaurar, tudo 0; `down -v` 0, sem restos do projeto de prova.
    - Numa cópia descartável: a primeira versão da checagem do catálogo reprovou uma coluna `serial` correta; corrigida antes do commit, passou com os tipos e defaults citados na nota técnica e reprovou defaults alterados à mão.
    - Não executados: `gh pr checks` e `pnpm audit`.
- Desvios: dois comandos de edição falharam na leitura pelo shell, sem alterar arquivos, e foram refeitos com a ferramenta de escrita.
- Último commit verde antes deste registro: `04abddc`.
- Pendências, riscos e limitações: ver a nota técnica. Em destaque: Docker remoto sem suporte no helper; dependência de API protegida a rever em cada atualização do Testcontainers; o Ryuk publica a porta 8080 em `0.0.0.0` durante os testes; a checagem do catálogo não cobre índices nem outras restrições além da chave primária.
- Próxima ação recomendada: o tech lead prova o novo HEAD e encaminha a reinspeção. O CI continua dependendo de push e PR autorizados.
- Estado: em andamento.

### 1.4 — Inspeção e correção, rodada 2 de 2 (última)

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.4, achados da reinspeção R2-01, R2-02, R2-03 e R2-06.
- Branch e commit: `etapa/1.4-banco-e-migrations`, base `79e709f`. Correções em `ca088e3` (01, 02 e 06) e `d2e6d7b` (03). O commit de documentação é o que introduz este registro.
- Objetivo e critérios de aceitação: a reinspeção do Codex, em sessão nova, retornou REVISE com seis achados e considerou resolvidos FLOW-14-01 a 06. Decisão do Rodrigo em 28/11/2026: corrigir R2-01, 02, 03 e 06 e adiar R2-04 e R2-05.
- Alterações realizadas:
    - 01: journal e hashes lidos só com a trava; depois do migrator, ainda sob a trava, os hashes aplicados são comparados com os validados e com o disco.
    - 02: `DATABASE_URL` com `host` ou `hostaddr` na query é recusada.
    - 03: `db:migrate` imprime etapa, código conferido e somente mensagens do projeto. O aviso de erro de conexão passou a usar o mesmo filtro de código.
    - 06: no teste, o bloqueio é adquirido e liberado em `try/finally`, com a conexão sempre devolvida; o teardown tenta todas as limpezas.
- Arquivos relevantes: `packages/database/src/` (`migrate.ts`, `migrate-cli.ts`, `database-url.ts`, `errors.ts`, `client.ts` e os testes), `packages/database/README.md` e a nota técnica.
- Decisões e ADRs: sem ADR novo.
- Documento técnico (docs/technical/): [1.4 — Banco local e migrations](technical/1.4-banco-e-migrations.md).
- Worker e revisor (modelo/esforço pedido e observado): worker pedido Claude Sonnet 5.5 medium (ordem 1.4); observado `claude-sonnet-5-5`, com `CLAUDE_EFFORT=medium` no ambiente da sessão. Reinspetor pedido Codex GPT-6.2 Sol medium; o modelo observado dele não foi informado ao worker.
- Prova do HEAD anterior, feita pelo tech lead num clone limpo de `79e709f`, conforme repassada ao worker: tudo saiu com 0, com `test` 11, `test:integration` 14 e `db:migrate` duas vezes.
- Comandos de validação e resultados reais:
    - Antes dos commits `ca088e3` e `d2e6d7b`, `index`, `identity` e `message` saíram com 0; depois, `history` saiu com 0. As mensagens começam sem BOM.
    - Clone limpo, em `ca088e3` e em `d2e6d7b`: `install`, `format:check`, `lint`, `typecheck`, `test`, `build`, `db:check` e `test:integration` saíram com 0.
    - Em `d2e6d7bafac2d55f8735c4c8363233ce771a8ddf`: também `index`, autoteste (43 casos), `history`, `up -d --wait` no projeto `flowops-proof-1-4` e `db:migrate` duas vezes, com 0; `test` 19 e `test:integration` 17.
    - Erros propositais no mesmo clone, desfeitos sem commit:
        - 01: arquivo alterado enquanto o `db:migrate` esperava a trava, 1. `test:integration` 1 com a leitura antes da trava (1 falha), sem a conferência posterior (2 falhas) e conferindo só o disco (1 falha).
        - 02: `db:migrate` com `?host` e `?hostaddr`, 1 em cada; sem a recusa, `test` 1.
        - 03: senha errada (`28P01`), banco inexistente (`3D000`), porta fechada (`ECONNREFUSED`) e SQL com erro (`42P01`), 1 em cada, sem URL nem marcador na saída; imprimindo a mensagem do erro, `test` 1.
        - 06: falha induzida no teste da trava, `test:integration` 1, sem estouro de hook; falha induzida ao fechar uma conexão no teardown, 1. Nos dois, nenhum contêiner PostgreSQL de teste nem pasta temporária restou.
    - Repetidos das rodadas anteriores: coluna editada à mão (`db:check` 0, `test:integration` 1); hash alterado, 1; sem a validação, 1; contêiner padrão, 1; URLs inválidas, 1; espera da trava por 12 segundos, 0; sem a trava, 1; sem o listener, `test` e `test:integration` 1; drift (duas vezes), renomeação, snapshot e expectativa errada, 1. Restaurado, tudo 0; `down -v` 0, sem restos do projeto de prova.
    - Não executados: `gh pr checks` e `pnpm audit`.
- Último commit verde antes deste registro: `d2e6d7b`.
- Pendências, riscos e limitações:
    - **Para a ordem da 2.3a**, quando o schema real existir: R2-04 (enum fora do `search_path` ou com aspas na comparação de catálogo) e R2-05 (restrições `CHECK` não comparadas).
    - Vistos nesta rodada e não corrigidos, por estarem fora do pedido: `port`, `user` e `password` na query têm prioridade sobre a autoridade; um espaço antes da URL passa na validação e o driver lê o host `base`.
    - Socket Unix sem suporte. A conferência posterior detecta a divergência, mas não desfaz a migração. Demais limitações na nota técnica.
- Próxima ação recomendada: o tech lead prova o novo HEAD. Não há outra rodada de correção; o Rodrigo decide sobre o que restar. O CI continua dependendo de push e PR autorizados.
- Estado: em andamento.

### 1.4 — Inspeção e correção, rodada extra (3, última)

- Data: 28/11/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.4, achados R3-01 a R3-07.
- Branch e commit: `etapa/1.4-banco-e-migrations`, base `6d6efa2`. Correções em `37921f2` (limpeza, parte do 07), `bcd57c7` (01, 02 e o restante do 07), `4fe861a` (03, 04 e 05) e `e6208b0` (06). O commit de documentação é o que introduz este registro.
- Objetivo e critérios de aceitação: a reinspeção do Codex depois da rodada 2 retornou REVISE com sete achados, nenhum alto. Em 28/11/2026 o Rodrigo decidiu por **uma rodada extra, além das duas previstas, a última**, com escopo fechado nesses sete.
- Alterações realizadas:
    - 01 e 02: sob a trava, as migrations são copiadas para um temporário privado; a cópia é validada e entregue ao migrator; o banco é conferido (datas e hashes) contra ela; a comparação com a pasta original só diagnostica edição concorrente; a cópia é removida no `finally`.
    - 03, 04 e 05: `DATABASE_URL` sem espaço nas pontas, query limitada a `sslmode` e `application_name`, host decodificado sem `/` inicial nem `%`; o driver recebe o texto conferido.
    - 06: só saem códigos de uma lista; o resto vira `desconhecido`.
    - 07: testes de trava com limite explícito; cada pool tem prazo para encerrar, e o contêiner para mesmo assim.
- Arquivos relevantes: `packages/database/src/` (`migrate.ts`, `database-url.ts`, `errors.ts`, `testing/` e os testes), `packages/database/README.md` e a nota técnica.
- Decisões e ADRs: sem ADR novo e sem dependência nova. O `pg-connection-string` é carregado só nos testes, a partir do `pg`.
- Documento técnico (docs/technical/): [1.4 — Banco local e migrations](technical/1.4-banco-e-migrations.md).
- Worker e revisor (modelo/esforço pedido e observado): worker pedido Claude Sonnet 5.5 medium (ordem 1.4); observado `claude-sonnet-5-5`, com `CLAUDE_EFFORT=medium` no ambiente da sessão. Reinspetor previsto: Codex; o modelo observado dele não foi informado ao worker.
- Prova do HEAD anterior, feita pelo tech lead num clone limpo de `6d6efa2`, conforme repassada ao worker: tudo saiu com 0, com `test` 19, `test:integration` 17 e `db:migrate` duas vezes.
- Comandos de validação e resultados reais:
    - Antes dos quatro commits, `index`, `identity` e `message` saíram com 0; depois, `history` saiu com 0. As mensagens começam sem BOM.
    - Clone limpo, em cada um dos quatro commits: `install`, `format:check`, `lint`, `typecheck`, `test`, `build`, `db:check` e `test:integration` saíram com 0.
    - Em `e6208b061fa1303713086b6936d18be99a83a819`: também `index`, autoteste (43 casos), `history`, `up -d --wait` no projeto `flowops-proof-1-4` e `db:migrate` duas vezes, com 0; `test` 60 e `test:integration` 22.
    - Erros propositais no mesmo clone, desfeitos sem commit:
        - 01 e 02: `db:migrate` com só a data alterada e com o SQL substituído durante a espera, 1 em cada, sem aplicar nada. `test:integration` 1 com o migrator lendo a pasta original, com a cópia feita antes da trava, sem conferir o banco, conferindo só o hash, sem comparar as pastas e sem remover a cópia.
        - 03 a 05: `db:migrate` com `port`, `user`, `password`, `host` ou parâmetro desconhecido na query, espaço inicial ou final e host `%2F` ou `%25`, 1 em cada, sem imprimir o valor; com `sslmode` e `application_name`, 0. Sem a allowlist, sem a recusa de espaços ou sem a do host, `test` 1.
        - 06: senha errada (`28P01`), banco inexistente (`3D000`), porta fechada (`ECONNREFUSED`) e SQL com erro (`42P01`), 1 em cada; imprimindo qualquer código ou sem separar a origem, `test` 1.
        - 07: teste da trava 7 segundos mais lento, 0; o mesmo com limite de 5 segundos, 1. Conexão nunca devolvida num pool do teste e no pool do servidor, `test:integration` 1 em cada, com o prazo estourado, sem estouro de hook, contêiner já removido ainda durante o processo e nenhum temporário restante. Sem o prazo no código, `test` 1. Falha induzida no teste da trava, 1.
    - Repetidos das rodadas anteriores: coluna editada à mão (`db:check` 0, `test:integration` 1); hash alterado e journal fora de ordem, 1; sem a validação, 1; contêiner padrão, 1; URLs inválidas, 1; espera da trava por 12 segundos, 0; sem a trava, 1; sem o listener, `test` e `test:integration` 1; imprimindo a mensagem do driver, `test` 1; drift (duas vezes), renomeação, snapshot e expectativa errada, 1. Restaurado, tudo 0; `down -v` 0, sem restos do projeto de prova.
    - Não executados: `gh pr checks` e `pnpm audit`.
- Último commit verde antes deste registro: `e6208b0`.
- Pendências, riscos e limitações:
    - Continuam adiados para a ordem da 2.3a: R2-04 e R2-05.
    - Uma migration ainda não aplicada que mude durante a espera pela trava é aplicada na versão nova, porque a cópia é feita depois da trava.
    - O que a URL omite o driver completa com variáveis `PG*` ou padrões; os valores de `sslmode` não são conferidos; com espaço no meio da URL, a senha pode ser decodificada de outro jeito. Demais limitações na nota técnica.
- Próxima ação recomendada: o tech lead prova o novo HEAD. Não há mais rodada de correção; o Rodrigo decide sobre o que restar. O CI continua dependendo de push e PR autorizados.
- Estado: em andamento.

### 1.4 — Registro do tech lead após a rodada extra (28/11/2026)

- HEAD: `e5821ca`. A worker não concluiu a prova desse HEAD por falta de memória no sistema; a prova completa dela vale para `e6208b0`, o último commit de código.
- Evidências do tech lead (Claude Opus 5.5):
    - Clone descartável de `e5821ca`, no Git Bash. Todos saíram com 0:
        - `pnpm install --frozen-lockfile`, `bash scripts/check-hygiene.sh index`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`;
        - `pnpm test` (60 testes), `pnpm build`, `pnpm db:check`, `bash scripts/check-hygiene-test.sh` e `history`;
        - `docker compose -p flowops-tl-1-4 up -d --wait`, `pnpm db:migrate` duas vezes, `pnpm test:integration` (22 testes) e `down -v`.
    - Nenhum assunto de commit entre `33368b8` e `e5821ca` tem BOM.
- Inspeções (Codex, pedido GPT-6.2 Sol medium; o runner não informou o modelo observado):
    - Inspeção inicial: REVISE, 6 achados (FLOW-14-01 a 06), corrigidos na rodada 1.
    - Reinspeção 1: REVISE, 6 achados (R2-01 a 06). Na rodada 2, R2-01, 02, 03 e 06 foram corrigidos; R2-04 e R2-05 foram adiados para a 2.3a.
    - Reinspeção 2: REVISE, 7 achados (R3-01 a 07). Foram corrigidos numa rodada extra decidida pelo Rodrigo, com escopo fechado: um achado novo só reabre a correção se for alto.
    - Conferência final, só dos R3: APPROVED, com os 7 resolvidos e nenhum achado alto. O runner registrou a execução como `failed`, porque a regra dele não aceita APPROVED com achados médios em aberto; aqui esses achados médios são os do backlog abaixo, por decisão do Rodrigo.
- Backlog para ordem futura, antes do uso do migrator com credenciais reais, ou seja, antes da 6.3; parte cabe na 1.5 ou na 2.3a:
    - FLOW-14-B01 (média): variáveis `PG*` (`PGPORT`, `PGOPTIONS`) completam ou alteram a conexão do CLI.
    - FLOW-14-B02 (média): `sslmode` aceita qualquer valor, inclusive `no-verify`.
    - FLOW-14-B03 (baixa): espaço literal na URL faz a senha com `%2F` ser decodificada de outro jeito.
    - FLOW-14-B04 (baixa): um SQLSTATE inventado pelo servidor, com formato válido, aparece no diagnóstico.
    - FLOW-14-B05 (média): uma `tag` do journal editada à mão pode apontar para fora da cópia validada.
    - R2-04 e R2-05 (2.3a): enum fora do `search_path` e `CHECK` na comparação de catálogo.
- Estado: em andamento, aguardando a aprovação do Rodrigo, o push da branch e o PR (CI) autorizados e a integração por fast-forward.

### 1.4 — Integração (02/12/2026)

- PR [#3](https://github.com/RodrigoGedam/flowops/pull/3): `verify` passou (43 s) e `integration` passou (52 s), na primeira execução no Linux. Os passos foram Compose, `db:migrate`, `test:integration` e `down -v`.
- O Rodrigo aprovou a 1.4 em 02/12/2026. A `main` avançou por fast-forward até `c358243`. Antes do push da `main`, `history` e `index` saíram com 0. O PR #3 ficou como merged, a branch remota foi apagada e o worktree foi removido. A branch remota `etapa/1.3-ci-inicial` também foi apagada, por autorização do Rodrigo: daqui em diante, a branch remota de cada subetapa é apagada depois da integração.
- O push da `main` coincidiu com uma indisponibilidade do GitHub Actions, e o CI de push de `c358243` não foi criado. O commit seguinte na `main` dispara o CI.
- Estado: concluído e validado.

## 1.5a — Endurecimento do pacote de banco

- Data: 02/12/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.5a (backlog FLOW-14-B01 a B05 da 1.4).
- Branch e commit: `etapa/1.5a-endurecimento-do-banco`, base `5acb7b3`. Código e testes em `ae8ae72`. O commit de documentação é o que introduz este registro.
- Objetivo e critérios de aceitação: fechar B01 a B05 no `packages/database`, conforme a [ordem 1.5a](work-orders/1.5a.md).
- Alterações realizadas:
    - B01: `createDatabase` (e o CLI) recusa a conexão se houver variável `PG*` que o `pg` 8.23.1 lê, citando só os nomes. Decisão do tech lead depois de eu confirmar que o `pg` não tem como ignorar o ambiente.
    - B02: `sslmode` só aceita `disable`, `prefer`, `require` e `verify-full`, uma vez; host não local exige `verify-full`.
    - B03: espaço literal (e caractere de controle) em qualquer parte da URL é recusado.
    - B04: só SQLSTATE de uma lista fixa saem no diagnóstico.
    - B05: cada `tag` do journal da cópia validada é conferida (nome simples e arquivo comum) antes do Drizzle ler.
- Arquivos relevantes: `packages/database/src/` (`client.ts`, `database-url.ts`, `errors.ts`, `migrate.ts` e os testes), `packages/database/README.md` e a seção 1.5a da [nota técnica](technical/1.4-banco-e-migrations.md).
- Decisões e ADRs: sem ADR e sem dependência nova. A decisão do B01 está na nota técnica.
- Documento técnico (docs/technical/): seção "1.5a" da nota [1.4 — Banco local e migrations](technical/1.4-banco-e-migrations.md), conforme a ordem.
- Worker e revisor (modelo/esforço pedido e observado): worker pedido Claude Sonnet 5.5 medium; observado `claude-sonnet-5-5`, com `CLAUDE_EFFORT=medium`. Inspetor previsto: Codex, ainda não executado.
- Desvios da ordem:
    - B01: a ordem pedia config explícita do `pg`; o `pg` não permite ignorar o ambiente, perguntei e o tech lead decidiu recusar (falhar fechado).
    - A lista de variáveis traz `PGHOSTADDR` e `PGCLIENTENCODING`, pedidas pelo tech lead mas não lidas pelo `pg` 8.23.1, e `PGCLIENT_ENCODING`, que ele lê.
    - B03 também recusa tab e quebra de linha no meio da URL, que o `URL` do Node descarta.
    - Um teste existente passou a usar `sslmode=verify-full` no host fictício remoto e `application_name=a%!` no lugar de `a b`, por causa das novas regras.
- Comandos de validação e resultados reais:
    - Antes de cada commit, `index`, `identity` e `message` saíram com 0; depois, `history` saiu com 0. A mensagem começa sem BOM (`66 69 78`).
    - Clone limpo de `ae8ae72` (código idêntico ao do HEAD; só a documentação difere), todos com 0: `install`, `index`, `format:check`, `lint`, `typecheck`, `test` (94 testes), `build`, `db:check`, autoteste da higiene e `history`.
    - Mesmo clone, projeto `flowops-proof-1-5a`: `up -d --wait`, `db:migrate` duas vezes, `test:integration` (33 testes) e `down -v`, todos com 0; nenhum contêiner restante do projeto.
    - Erros propositais, desfeitos sem commit, cada um com saída 1: B01 sem a chamada de `assertNoDriverEnvironment` (`test`, 5 falhas); B02 sem a conferência de `sslmode` e do host (`test`, 9); B03 sem a recusa de espaço (`test`, 4); B04 com o formato no lugar da lista (`test`, 2); B05 sem `assertJournalTagsInside` (`test:integration`, 11).
    - Não executados: `gh pr checks` e `pnpm audit`. Nada de push, remote, PR ou merge.
- Último commit verde antes deste registro: `ae8ae72`.
- Pendências, riscos e limitações:
    - Quem tem `PG*` no shell precisa removê-las para o `db:migrate` e `startTestDatabase`.
    - R2-04 e R2-05 seguem para a 2.3a.
- Próxima ação recomendada: inspeção do Codex com escopo fechado nos 5 itens; depois, push, PR e integração, se o Rodrigo autorizar.
- Estado: em andamento.

### 1.5a — Rodada 1 de correção (02/12/2026)

- Inspeção (Codex, pedido GPT-6.2 Sol medium): REVISE, 2 achados altos (FLOW-15A-01 e 02) e 6 baixos. O tech lead provou `4788d91` num clone limpo: tudo saiu com 0 (`test` 94, `test:integration` 33).
- Correção em `9157bc5` (código e testes) e no commit de documentação que introduz este registro. Detalhes na seção "Rodada 1 da inspeção" da [nota técnica](technical/1.4-banco-e-migrations.md).
- Validação da rodada: o tech lead também fará a prova do novo HEAD. Esta worker rodou `test` (110 testes) e `test:integration` (33 passam e 2 são pulados no Windows: os de link simbólico, que rodam no CI) antes do commit; a prova completa do HEAD final consta no `worker_done`.
- Erros propositais, desfeitos sem commit, cada um com saída 1: sem a recusa de `%` malformado, sem a recusa de nome de parâmetro codificado, sem `rejectUnauthorized`, senha vazia no lugar da função (pgpass), sem `PGPASSFILE` na lista, sem a checagem de ambiente antes do contêiner, sem remover o contêiner na falha do pool e com a mensagem antiga do espaço. O FLOW-15A-06 não pôde ser provado com erro proposital no Windows (o símbolo exige privilégio): os dois testes ficam pulados aqui e precisam do CI.
- Desvios: senha como função em vez de `''` (o `''` não impede o pgpass); `servername` omitido para IP.
- Backlog: FLOW-15A-04 (baixa), a checagem `PG*` só na criação do pool.
- Estado: em andamento.

### 1.5a — Rodada 2 de correção (02/12/2026)

- Registro do tech lead da rodada 1: a prova de `9d31526` num clone limpo saiu toda com 0 (7 passos do CI com `test` 110, `db:check`, autoteste da higiene, `history`, `compose up`, `db:migrate` duas vezes, `test:integration` com 33 passados e 2 pulados por link simbólico no Windows, e `down -v`), sem BOM.
- Reinspeção (Codex, sessão nova): REVISE, 1 alto (FLOW-15A-09) e 5 baixos (10 a 13 e o registro 08). Esta é a última rodada de correção; achados novos que não forem altos vão para o backlog.
- Correção em `0360bbc` (código e testes) e no commit de documentação que introduz este registro. Detalhes na seção "Rodada 2 da inspeção" da [nota técnica](technical/1.4-banco-e-migrations.md).
- Erros propositais, desfeitos sem commit, cada um com saída 1: sem a recusa de porta 0, sem a de usuário ausente, com os colchetes tirados de qualquer host, e sem `assertNoLinks` (teste com a junção em `meta/`). O teste do FLOW-15A-12 e os de link de arquivo ficam pulados no Windows e dependem do CI (Linux).
- Antes do commit, a worker rodou `test` (117) e `test:integration` (34 passados e 3 pulados). A prova do novo HEAD num clone limpo é do tech lead.
- Backlog: FLOW-15A-04 (baixa), a checagem `PG*` só na criação do pool.
- Estado: em andamento.

### 1.5a — Registro do tech lead e correção final (02/12/2026)

- Prova do tech lead (Claude Opus 5.5), num clone limpo de `531d0cd`, no Git Bash. Tudo saiu com 0:
    - os 7 passos do CI (`test` com 117), `db:check`, o autoteste da higiene e `history`;
    - `docker compose -p flowops-tl-1-5a up -d --wait`, `db:migrate` duas vezes, `test:integration` (34 passados e 3 pulados por link simbólico no Windows) e `down -v`.

    Nenhum assunto de commit tem BOM.

- Conferência final (Codex, sessão nova): REVISE, com 1 alto e 5 baixos. FLOW-15A-08, 09, 10, 11 e 13 foram dados como resolvidos.
    - FLOW-15A-14 (alto): dois testes de link ainda esperavam a mensagem anterior à recusa de links (FLOW-15A-09). No Windows eles são pulados; no CI Linux, reprovariam o job `integration`.
- Decisão do Rodrigo (02/12/2026), opção 1. As 2 rodadas já tinham sido usadas, então o tech lead corrigiu só o mínimo:
    - as duas asserções do FLOW-15A-14;
    - o FLOW-15A-18 (este registro);
    - o FLOW-15A-19 (dois trechos da nota técnica 1.4 sobre o contrato do `createDatabase`).

    O Codex inspeciona só esse diff, e o CI Linux do PR prova os testes de link.

- Backlog, para uma ordem futura:
    - FLOW-15A-04 (baixa): a checagem `PG*` só roda na criação do pool;
    - FLOW-15A-15 (baixa): a raiz das migrations trocada por uma junção durante a execução não é detectada na conferência posterior (o SQL aplicado continua vindo da cópia validada);
    - FLOW-15A-16 (baixa): o teste do FLOW-15A-12 passaria mesmo sem a correção;
    - FLOW-15A-17 (baixa): escapes `%00` e UTF-8 inválido na URL não são recusados com mensagem própria.
- Estado: em andamento, aguardando a inspeção do diff do tech lead, o PR e a aprovação do Rodrigo.

## 1.5b — Esqueleto de API e worker

- Data: 02/12/2026.
- Fase / ID da tarefa: etapa 1, subetapa 1.5b.
- Registro do tech lead (02/12/2026): a 1.5a foi aprovada pelo Rodrigo e integrada à `main` por fast-forward até `bc29140`. O PR #4 está merged, e os jobs `verify` e `integration` passaram (37/37 testes de integração no Linux). A branch remota foi apagada. Estado da 1.5a: concluído e validado.
- Branch e commit: `etapa/1.5b-api-e-worker`, base `bc29140` (`main`). Commits de código: `238aba7` (logger), `52066a9` (API), `a46c985` (worker) e `0ebd08f` (remoção do canário). O commit de documentação é o que introduz este registro.
- Objetivo e critérios de aceitação: dois processos, `apps/api` e `apps/worker`, que sobem, registram logs JSON pelo mesmo logger e encerram de forma limpa; API com health check, validação de ambiente e erros RFC 9457; remoção do `toolchain-canary`. Aceite na [ordem 1.5b](work-orders/1.5b.md).
- Alterações realizadas:
    - `packages/observability`: `createLogger` (pino, campos `service` e `env`, `redact` de `authorization` e `cookie`).
    - `apps/api`: NestJS com Fastify, `GET /health`, `env.ts` com Zod (`NODE_ENV`, `HOST`, `PORT`, `LOG_LEVEL`), filtro global RFC 9457 com `requestId` gerado no servidor (`x-request-id`), log da requisição sem corpo, query string nem cabeçalhos, `shutdown()` único (SIGTERM, SIGINT e IPC) com prazo de 10 s.
    - `apps/worker`: `env.ts`, laço ocioso com temporizador ativo, `shutdown()` único com o mesmo prazo.
    - Raiz: scripts `dev:api` e `dev:worker`, `.env.example`, `tsconfig.json`, `AGENTS.md` (comandos de prova) e README de setup.
    - `packages/toolchain-canary` removido, com as referências em `tsconfig.json`, no lockfile e na nota 1.2.
- Arquivos relevantes: `packages/observability/`, `apps/api/`, `apps/worker/`, `package.json`, `tsconfig.json`, `.env.example`, `README.md`, `AGENTS.md` e a [nota técnica](technical/1.5b-api-e-worker.md).
- Decisões e ADRs: sem ADR. Decorators nos testes sem `unplugin-swc`: `@Inject(LOGGER)` explícito, sem dependência nova. Detalhes na nota técnica.
- Documento técnico (docs/technical/): [1.5b — Esqueleto de API e worker](technical/1.5b-api-e-worker.md), com versões, fontes e a diferença de SIGTERM no Windows.
- Worker e revisor (modelo/esforço pedido e observado): worker pedido Claude Sonnet 5.5 medium; observado `claude-sonnet-5-5`, com `CLAUDE_EFFORT=medium`. Inspetor previsto: Codex, ainda não executado.
- Desvios da ordem:
    - Os `package.json` de `apps/api` e `apps/worker` entraram no primeiro commit (`238aba7`), junto com o do logger, porque o `pnpm install` do lock precisava dos três; o código dos apps veio nos commits seguintes.
    - O `git grep toolchain-canary` ainda acha as ordens de trabalho 1.2, 1.4 e 1.5b e este handoff, que são históricos e fora dos arquivos da ordem.
    - O `@nestjs/testing` está instalado, como a ordem prevê, mas os testes atuais usam o `createApp` direto.
    - O teste de `SIGTERM` real fica pulado no Windows e só roda no CI Linux.
- Comandos de validação e resultados reais:
    - Antes de cada commit, `index`, `identity` e `message` saíram com 0; depois, `history` saiu com 0. Nenhuma mensagem tem BOM (começam por `66 65 61`, `63 68 6f` e `64 6f 63` nos três tipos de assunto).
    - Clone limpo de `2976524` (o commit de documentação; o código é o de `0ebd08f`), todos com 0: `install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (141 passados e 2 pulados: os de SIGTERM real, só no Linux), `build`, `db:check` e o autoteste da higiene.
    - Mesmo clone, projeto `flowops-proof-1-5b`: `up -d --wait`, `db:migrate` e `test:integration` (34 passados e 3 pulados) com 0; `down -v` com 0, sem contêiner nem volume restante do projeto.
    - API e worker compilados, iniciados como o `dev:*` faz (`node --env-file-if-exists=.env`), com encerramento por mensagem IPC (o SIGTERM real não existe no Windows): a API respondeu `GET /health` com 200 e `{"status":"ok"}` e saiu com 0; o worker saiu com 0. O `pnpm dev:api` e o `pnpm dev:worker` também subiram pelo script (health 200 e `worker ready`), e os processos foram encerrados à força depois.
    - Erros propositais, desfeitos sem commit, cada um com a prova reprovando: laço do worker com `unref()` (teste "stays alive"), 500 com a mensagem interna no `detail` (teste do 500) e caminho do log com a query string (teste do log).
    - Não executados: `gh pr checks` e `pnpm audit`; o SIGTERM real (só o CI Linux o prova). Nada de push, remote, PR ou merge.
- Último commit verde: `2976524` (documentação sobre o código de `0ebd08f`).
- Pendências, riscos e limitações: o log registra o caminho, não o padrão da rota; a prontidão com banco, o `bodyLimit` e o leitor JSON próprio ficam para a 2.6a; o `SIGTERM` real depende do CI Linux.
- Próxima ação recomendada: inspeção do Codex (escopo da ordem 1.5b) e, depois, push e PR com a autorização do Rodrigo; o CI Linux prova o SIGTERM real.
- Estado: em andamento.

### 1.5b — Rodada 1 de correção (02/12/2026)

- Inspeção (Codex, pedido GPT-6.2 Sol medium): REVISE, 6 achados médios e 5 baixos, nenhum alto (FLOW-15B-01 a 11). O tech lead provou `a1460c5` num clone limpo: `test` com 141 passados e 2 pulados, `test:integration` com 34 passados e 3 pulados, e o teste manual (`/health` 200; `/nao-existe?token=X` 404 em problem+json, sem o marcador no log).
- Correção no commit de código desta rodada e no commit que registra a prova. Detalhes na seção "Rodada 1 da inspeção" da [nota técnica](technical/1.5b-api-e-worker.md).
- Desvio aprovado pelo tech lead (FLOW-15B-03): um único responsável pelos sinais, o tratador próprio, sem `enableShutdownHooks()`, porque o Nest 12 reenviaria o sinal. O sinal real vai em `app.close(signal)`.
- Desvios e decisões: o FLOW-15B-11 não muda código. As únicas ocorrências de `toolchain-canary` no `git grep` são as ordens históricas 1.2, 1.4 e 1.5b e este handoff (exceção registrada pelo tech lead). O `PORT=0` passou a ser aceito pela API, para os testes.
- Estado: em andamento.

#### 1.5b — Prova da rodada 1

- Antes do commit de código `0c9fd0e`: `index`, `identity` e `message` com 0; depois, `history` com 0; mensagem sem BOM (`66 69 78`).
- Clone limpo de `0c9fd0e` (o código final; só este registro difere), todos com 0: `install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (160 passados e 2 pulados, os de SIGTERM real), `build`, `db:check` e o autoteste da higiene.
- Mesmo clone, projeto `flowops-proof-1-5b`: `up -d --wait`, `db:migrate` e `test:integration` (34 passados e 3 pulados) com 0; `down -v` com 0, sem contêiner nem volume restante.
- API e worker compilados, iniciados com `node --env-file-if-exists=.env`, `PORT=0` e o opt-in de IPC: a API logou `api ready` com a porta efetiva, respondeu `/health` com 200 e saiu com 0 por IPC; o worker saiu com 0. Os logs de inicialização do Nest saíram em JSON (`context` `RouterExplorer` e `NestApplication`). Nenhum processo restante.
- Não executados: `gh pr checks`, `pnpm audit` e o SIGTERM real (só o CI Linux). Nada de push, remote, PR ou merge.
- Último commit verde: `0c9fd0e`. Próxima ação: reinspeção do Codex (última rodada) e, depois, push e PR com a autorização do Rodrigo.

### 1.5b — Reinspeção e integração (02/12/2026)

- Prova do tech lead (Claude Opus 5.5) num clone limpo de `8a5b47a`, no Git Bash. Tudo saiu com 0:
    - os 7 passos do CI (`test` com 160 passados e 2 pulados, os de SIGTERM real), `db:check`, o autoteste da higiene e `history`;
    - Compose `flowops-tl-1-5b`: `up -d --wait`, `db:migrate`, `test:integration` (34 passados e 3 pulados) e `down -v`.

    Nenhum assunto de commit tem BOM. Teste manual: `GET /%ZZ` respondeu 400 em `application/problem+json`, com `x-request-id`, e a inicialização do Nest saiu em JSON.

- Reinspeção (Codex, pedido GPT-6.2 Sol medium, observado não informado, sessão nova, escopo fechado): APPROVED. FLOW-15B-01 a 10 resolvidos; o 11 é a exceção das ordens históricas.
- Backlog, todos baixos, para uma ordem futura:
    - FLOW-15B-12: o 431 do parser (cabeçalho grande demais) sai do Fastify fora do RFC 9457 e sem `x-request-id`;
    - FLOW-15B-13: o stack sanitizado pode copiar uma linha da mensagem que comece com `at `;
    - FLOW-15B-14: um alvo HTTP em forma absoluta, com credenciais, pode gravá-las no campo `path` do log;
    - FLOW-15B-15: os testes de processo herdam `FLOWOPS_TEST_IPC_SHUTDOWN` do terminal;
    - FLOW-15B-16: o 503 durante o encerramento (`return503OnClosing`) sai fora do RFC 9457 e sem `x-request-id`.
- Publicação autorizada pelo Rodrigo: PR [#5](https://github.com/RodrigoGedam/flowops/pull/5). Os jobs `verify` (162/162 testes, inclusive os de SIGTERM real) e `integration` (37/37) passaram.
- Integração aprovada pelo Rodrigo: fast-forward da `main` até `8a5b47a`, `history` e `index` com 0, e push da `main`. O PR #5 ficou merged, e a branch remota e o worktree foram removidos.
- Último commit verde: `8a5b47a`.
- Estado: concluído e validado.

## 2.1a — Leitor iterativo de JSON

- **Data** 04/12/2026.
- **Fase / ID da tarefa** Etapa 2, subetapa 2.1a.
- **Branch e commit** `etapa/2.1a-leitor-json`, base `7ef8a74` (`main`). Código em `b248d8a68048121433cf88a191a15b9df6a784de`. O commit documental introduz este registro.
- **Objetivo e critérios de aceitação** Leitor sem recursão, com limite de profundidade, recusa de membros repetidos, preservação dos tokens numéricos e recortes exatos. Provas conforme a [ordem 2.1a](work-orders/2.1a.md), incluindo comparação com `JSON.parse`, cinco defeitos propositais e clone limpo.
- **Alterações realizadas** Pacote `@flowops/workflow-engine` com leitor de texto e bytes, árvore tipada, erros discriminados e 98 testes. A regeneração por `pnpm install --lockfile-only --offline` saiu com `0` e preservou o lockfile porque o importador do novo pacote está vazio.
- **Arquivos relevantes** `packages/workflow-engine/`, `tsconfig.json`, `docs/technical/2.1a-leitor-json.md`, `docs/technical/README.md` e este handoff.
- **Decisões e ADRs** Resultado discriminado, limites do envelope por `ReadonlyMap`, árvore com intervalos UTF-16 e decodificação estrita de todos os bytes antes da leitura. Aplicados os ADRs 0006 e 0008.
- **Documento técnico** [2.1a — Leitor iterativo de JSON](technical/2.1a-leitor-json.md).
- **Worker e revisor** Worker Codex GPT-6.2 Sol high solicitado. Os metadados consultados no Orca não informaram o modelo e o esforço observados. Inspeção Claude Sonnet 5.5 high solicitada, execução e observação pendentes.
- **Comandos de validação e resultados reais**
    - As pré-condições `pnpm install --frozen-lockfile` e `history` saíram com `0` no worktree. A primeira execução do pnpm retornou `127` por acesso ao executável no sandbox. O `git add` no sandbox retornou `128` por acesso ao índice compartilhado do worktree. Rodrigo autorizou as repetições fora do sandbox.
    - Antes do commit de código, `index`, `identity`, `message` e `format:check` saíram com `0`. Os primeiros bytes da mensagem foram `66 65 61`, sem BOM. `git commit -F` e `history` também saíram com `0`.
    - No worktree e no clone limpo de `b248d8a68048121433cf88a191a15b9df6a784de`, `lint`, `typecheck`, `test`, `build`, `db:check` e `pnpm --filter @flowops/workflow-engine test` saíram com `0`. A suíte geral teve 258 aprovados e 2 pulados de SIGTERM no Windows. O pacote teve 98 aprovados. No clone, `install --frozen-lockfile`, `index`, `format:check`, o autoteste da higiene e `history` também saíram com `0`.
    - Os cinco defeitos propositais saíram com `1`. Nomes sem decodificação e escalar contado como um nível reprovaram 2 testes cada. Texto numérico reconstruído e substituto sem par aceito reprovaram 5 cada. O percurso recursivo reprovou 1 com `RangeError`. As cinco alterações foram desfeitas antes do commit.
    - Uma tentativa de iniciar o script de prova pelo PowerShell saiu com `2` antes de clonar por causa das aspas. Na tentativa seguinte, com clone sob `node_modules`, `lint` antes da emissão de tipos saiu com `1`. `typecheck` e a repetição de `lint` saíram com `0`. `test` saiu com `1` ao transformar decorators em dois arquivos da API. A prova válida rodou em diretório temporário independente, com `typecheck` antes de `lint`.
- **Último commit verde (ponto de retomada)** `b248d8a` é o commit de código verificado. A prova do HEAD com este handoff é registrada no relatório Orca.
- **Pendências, riscos e limitações** Inspeção independente e aprovação do Rodrigo. CI Linux, integração com banco e Docker ficaram fora da execução local. Durante a leitura do script de higiene, a saída da ferramenta exibiu o endereço `noreply` configurado.
- **Próxima ação recomendada** Inspeção do Claude Sonnet 5.5 high a partir do HEAD da branch, com a ordem 2.1a e as provas do relatório Orca.
- **Estado** Em andamento.

### 2.1a — Rodada 1 de correção (04/12/2026)

- **Data** 04/12/2026.
- **Fase / ID da tarefa** Etapa 2, subetapa 2.1a, rodada 1 de até 2.
- **Branch e commit** `etapa/2.1a-leitor-json`. A sessão começou em `f9799d8`, que emendou a ordem após o handoff anterior. As correções estão em `17374d92394b93a363934f19dbb5c9627f347141`. O commit documental acrescenta este registro.
- **Objetivo e critérios de aceitação** Resolver R1 (alto), R2 e R3 (baixos) da inspeção, rodar as provas da ordem em clone limpo e substituir o quarto defeito proposital.
- **Alterações realizadas** O tokenizador preserva escapes de substitutos sem par e de U+0000. As duas entradas públicas validam todos os limites do modo escolhido e lançam `RangeError` para limites inválidos. O corpus inclui oito novas entradas malformadas comparadas com `JSON.parse` e um nome duplicado com substituto sem par escapado.
- **Arquivos relevantes** `packages/workflow-engine/src/reader/{reader,tokenizer,reader.test}.ts`, o README do pacote, a nota técnica e este handoff.
- **Decisões e ADRs** Rodrigo aprovou a emenda que aplica ENG-P10, P18 e V27 após a leitura e respeita a precedência de ENG-P22. As opções são validadas antes de processar a entrada, inclusive antes da decodificação de bytes. Permanecem aplicáveis os ADRs 0006 e 0008.
- **Documento técnico** [2.1a — Leitor iterativo de JSON](technical/2.1a-leitor-json.md).
- **Worker e revisor** Rodada pedida ao Codex GPT-6.2 Sol high. A inspeção anterior, reportada como Claude Sonnet 5.5 high em sessão nova, retornou REVISE. A sessão do worker não informou metadados independentes de modelo ou esforço observados. Reinspeção pendente.
- **Comandos de validação e resultados reais**
    - Pré-condições no worktree: `pnpm install --frozen-lockfile` e `history` com saída `0`.
    - Com os testes novos e o código anterior, o filtro do pacote saiu com `1`: 22 reprovaram e 101 passaram. Após a correção, saiu com `0`: 123 passaram.
    - Antes do commit de correção, `git add`, `index`, `identity`, `message` e `format:check` saíram com `0`. A mensagem foi gravada em UTF-8 sem BOM. `git commit -F` e `history` também saíram com `0`. A higiene teve a saída suprimida.
    - No worktree, `install --frozen-lockfile`, `typecheck`, `lint`, `test`, `build`, `db:check`, o autoteste da higiene e o filtro do pacote saíram com `0`. A suíte geral teve 283 aprovados e 2 pulados de SIGTERM no Windows. O pacote teve 123 aprovados. O relatório Orca registra o commit documental e o resultado da prova final em clone limpo.
    - Os cinco defeitos propositais saíram com `1` e foram desfeitos sem commit. Nomes sem decodificação reprovaram 4 testes, escalar contado como um nível reprovou 10, texto numérico reconstruído reprovou 5, recusa de substituto sem par reprovou 6 e percurso recursivo reprovou 1 com `RangeError`.
    - Ajustes durante as provas: a chamada direta a `pnpm.exe` falhou antes dos testes propositais (`ENOENT`, saída `1`). A execução por Git Bash resolveu. A primeira conferência de formatação saiu com `1` e a formatação do teste foi aplicada antes de adicioná-lo ao índice.
- **Último commit verde (ponto de retomada)** `17374d9`, com a implementação da rodada. O relatório Orca identifica o HEAD documental provado em clone limpo.
- **Pendências, riscos e limitações** Reinspeção e aprovação do Rodrigo. CI Linux, Docker e integração com banco ficaram fora desta prova local.
- **Próxima ação recomendada** Reinspeção independente da rodada 1 sobre o HEAD da branch.
- **Estado** Em andamento.

### 2.1a — Reinspeção e integração (04/12/2026)

- Emenda da ordem: a inspeção (Sonnet 5.5 high) achou o R1 (alto). A ordem mandava recusar o escape de substituto sem par, o que conflitava com ENG-P10, P18 e V27. O Rodrigo decidiu seguir o `engine.md`, e o tech lead emendou a ordem em `f9799d8`.
- Prova do tech lead (Claude Opus 5.5), num clone limpo de `0561b17`. Tudo saiu com 0:
    - os 7 passos do CI (`test` com 283 passados e 2 pulados), `db:check`, o autoteste da higiene e `history`;
    - `pnpm --filter @flowops/workflow-engine test`, com 123 passados.

    Nenhum commit tem BOM.

- Reinspeção (Sonnet 5.5 high, observado `claude-sonnet-5-5`, sessão nova, escopo fechado): APPROVED. R1, R2 e R3 estão resolvidos, e a emenda está coerente.
- Backlog, todos baixos:
    - 2.1a-B1: o `pnpm-lock.yaml` não lista o importer do `packages/workflow-engine`. Conferir na 2.1b se um install sem lockfile congelado o acrescenta;
    - 2.1a-B2: uma sobra de clone de prova em `node_modules` do worktree, removida com o worktree.
- Publicação autorizada pelo Rodrigo: PR [#6](https://github.com/RodrigoGedam/flowops/pull/6). Os jobs `verify` (285/285) e `integration` (37/37) passaram.
- Integração aprovada pelo Rodrigo: fast-forward da `main` até `0561b17`, `history` e `index` com 0, e push. O PR #6 ficou merged, e a branch remota e o worktree foram removidos.
- Worker: Codex GPT-6.2 Sol high, pedido; o modelo observado não aparece nos metadados do Orca. O Rodrigo autorizou, no terminal do worker, rodar fora do sandbox o pnpm das provas, o `git add`, os commits e o clone de prova.
- Último commit verde: `0561b17`.
- Estado: concluído e validado.

## 2.1b1 — Tipos, erros e validação estrutural

- **Data** 04/12/2026.
- **Fase / ID da tarefa** Etapa 2, subetapa 2.1b1.
- **Branch e commit** `etapa/2.1b1-validacao-estrutural`, base `f7ff08a` da `main`. Tipos e pipeline em `4b4ce7c1e25ce59fee55706128249568a61e1ec1`, regras V01–V10 em `14113cdf5a27e2ac1eaaa9b5a8121ef838709765`. O commit documental acrescenta este registro.
- **Objetivo e critérios de aceitação** Implementar a [ordem 2.1b1](work-orders/2.1b1.md), com tipos, limites, erros E01, fases E02 e validação V01–V10. Provar os oito itens de aceite, incluindo o clone do HEAD final e os cinco defeitos propositais.
- **Alterações realizadas** Nova API `validateGraphStructure` sobre a árvore do leitor. Os 58 testes adicionados incluem os erros exatos de V01–V10, os grafos G1 a G3, o ID compartilhado entre nó e conexão, os limites e a ordenação. Os detalhes dos erros são constantes em português.
- **Arquivos relevantes** `packages/workflow-engine/src/{graph,validation}/`, `packages/workflow-engine/src/index.ts`, `packages/workflow-engine/README.md`, `docs/technical/README.md`, a nota técnica e este handoff.
- **Decisões e ADRs** Aplicados os ADRs 0006 e 0008. O grafo tem novas listas e objetos de nós e conexões, com `config` por referência à árvore. A nota técnica registra as decisões da ordem sobre IDs utilizáveis, precedência e localização de erros. A API recebe apenas os limites de estrutura.
- **Documento técnico** [2.1b1 — Tipos, erros e validação estrutural](technical/2.1b1-validacao-estrutural.md).
- **Worker e revisor** Worker Codex GPT-6.2 Sol high solicitado. O processo do worker informou `gpt-6.2-sol` e `model_reasoning_effort=high`. Claude Sonnet 5.5 high solicitado para a inspeção independente. Execução e observação da inspeção pendentes.
- **Comandos de validação e resultados reais**
    - Pré-condições no worktree de `f7ff08a`: `pnpm install --frozen-lockfile` e `history` com saída `0`. A primeira chamada combinada via PowerShell perdeu as aspas do Git Bash, com saída `2` fora do sandbox. Executar cada prova em separado confirmou os resultados.
    - No worktree, os dois commits de código passaram em `git add`, `index`, `identity`, `message`, `git commit -F` e `history`, todos com saída `0`. As mensagens começaram por `66 65 61` em UTF-8 sem BOM. No primeiro commit, o script temporário retornou `2` ao interpretar um acento grave em seu último comando, depois de `git commit -F` e `history` terem saído com `0`. O segundo commit usou o script corrigido.
    - No worktree e antes dos dois commits de código, `install --frozen-lockfile`, `format:check`, `typecheck`, `lint`, `test`, `build`, `db:check`, autoteste da higiene, `git diff --cached --check` e `pnpm --filter @flowops/workflow-engine test` saíram com `0`. Em `4b4ce7c`, a suíte geral teve 289 aprovados e o motor teve 129. Em `14113cd`, a suíte geral teve 341 aprovados e o motor teve 181. A suíte geral pulou dois testes de SIGTERM real no Windows nas duas execuções.
    - Antes da implementação das regras e da exportação pública, os 52 novos testes da API saíram com `1` porque a função estava ausente. Com a implementação, eles passaram como parte dos 181 testes do motor.
    - Defeitos propositais, cada um com saída `1`: comparar a versão via `Number` (3 testes reprovados), continuar após a fase 2 (3), omitir o índice da entidade na ordenação (1), desconsiderar em V07 nós reprovados em V05 (2) e aceitar `position` (1). Cada arquivo foi restaurado antes da próxima prova. Depois das cinco restaurações, o pacote voltou a sair com `0`, com 181 testes aprovados.
    - B1 da 2.1a: clone descartável de `f7ff08ae64c5f198b378ad0d31037cf6553f1dfb` no temporário do sistema. `pnpm install --lockfile-only`, sem opção de congelamento, saiu com `0` para os seis projetos e deixou `pnpm-lock.yaml` intacto. O importer do motor continua ausente.
    - Fora do sandbox, com aprovação no terminal, foram executados Orca, a consulta aos campos de modelo e esforço do processo, o Git Bash com pnpm standalone para instalação, formatação e provas, as cinco mutações com restauração, a higiene, os comandos de staging e commit locais e os clones locais de prova no temporário do sistema. A higiene teve a saída suprimida.
    - A prova em clone limpo do HEAD documental e a higiene desse commit ficam no relatório Orca, com o hash após a criação do commit. CI Linux, Docker, integração com banco, operações remotas e inspeção independente ficaram fora da execução do worker.
- **Último commit verde (ponto de retomada)** `14113cd`, código com provas no worktree. O relatório Orca identifica o HEAD documental provado em clone limpo.
- **Pendências, riscos e limitações** A inspeção independente e a aprovação do Rodrigo estão pendentes. O sucesso de `validateGraphStructure` cobre V01–V10 e não autoriza publicar ou executar. O chamador precisa tratar a árvore compartilhada de `config` como somente leitura.
- **Próxima ação recomendada** Inspeção independente no HEAD da branch segundo a ordem 2.1b1.
- **Estado** Em andamento.

### 2.1b1 — Inspeção e integração (04/12/2026)

- Prova do tech lead (Claude Opus 5.5), num clone limpo de `0c1e601`. Tudo saiu com 0:
    - os 7 passos do CI (`test` com 341 passados e 2 pulados), `db:check`, o autoteste da higiene e `history`;
    - `pnpm --filter @flowops/workflow-engine test`, com 181 passados.

    Nenhum commit tem BOM, e não há `JSON.parse(` em produção.

- Inspeção (Sonnet 5.5 high, observado `claude-sonnet-5-5`, sessão nova): APPROVED na primeira rodada, sem correção. Os 3 achados baixos (F1 a F3) vão para a ordem da 2.1b2, conforme o ponto de retomada.
- B1 da 2.1a: o `pnpm install --lockfile-only` não acrescentou o importer, e o lockfile ficou inalterado. Item fechado.
- Publicação autorizada pelo Rodrigo: PR [#7](https://github.com/RodrigoGedam/flowops/pull/7). Os jobs `verify` (343/343) e `integration` (37/37) passaram.
- Integração aprovada pelo Rodrigo: fast-forward da `main` até `0c1e601`, `history` e `index` com 0, e push. O PR #7 ficou merged, e a branch remota e o worktree foram removidos.
- Worker: Codex GPT-6.2 Sol high, observado `gpt-6.2-sol` high. A cota de 5 horas acabou no meio, e a worker retomou depois do reset.
- Último commit verde: `0c1e601`.
- Estado: concluído e validado.

## 2.1b2 — Configurações e literais

- **Data** 04/12/2026.
- **Fase / ID da tarefa** Etapa 2, subetapa 2.1b2.
- **Branch e commit** `etapa/2.1b2-configuracoes-e-literais`, base `3521842`. Estrutura em `ae1253ef2636eb341539209118b8873ad7062759`, configurações e saídas em `f93ac440a3cac8d5e941e14fce1d5c98cb9a066d`, literais e grafo tipado em `d506d8d6183ad37239a74c272c8e30918538b146`. O quarto commit acrescenta este registro e as notas.
- **Objetivo e critérios de aceitação** Implementar V11–V18, V27–V29, P10/P11 e os ajustes F1–F3, com as provas do aceite 1 a 9. [Ordem 2.1b2](work-orders/2.1b2.md)
- **Alterações realizadas** As três primeiras fases devolvem um grafo com configurações tipadas e erros ordenados. P10/P11 usam o mesmo percurso e as mesmas decisões de Unicode e números dos literais. A fase estrutural retém índices e estados para a topologia. A nota da 2.1b1 cobre módulos, dependências, comando de testes, limitações e a regra V06 para extremos inválidos.
- **Arquivos relevantes** `packages/workflow-engine/src/{graph,input,validation}/`, `packages/workflow-engine/src/index.ts`, o README do motor, as notas e o índice em `docs/technical/` e este handoff.
- **Decisões e ADRs** ADRs 0006 e 0008. Os valores usam objetos comuns com propriedades próprias criadas por `Object.defineProperty`. V16 conta bytes da serialização compacta. Diante de um ID repetido, V17/V18 usam a primeira origem aprovada em V05/V09 e V07 impede o sucesso.
- **Documento técnico** [2.1b2 — Configurações e literais](technical/2.1b2-configuracoes-e-literais.md).
- **Worker e revisor** Codex GPT-6.2 Sol high solicitado e observado no processo como `gpt-6.2-sol` com esforço `high`. Claude Sonnet 5.5 high solicitado como inspetor independente em sessão nova. Execução e observação da inspeção pendentes.
- **Comandos de validação e resultados reais**
    - No worktree em `3521842`, `pnpm install --frozen-lockfile` e `bash scripts/check-hygiene.sh history` saíram com `0`.
    - Os três commits de código passaram em `git add`, `git diff --cached --check`, `index`, `identity`, `message`, `git commit -F`, `history`, `format:check`, `typecheck`, `lint`, `test`, `build`, `db:check` e `pnpm --filter @flowops/workflow-engine test`, com saída `0`. As mensagens começaram por `72 65 66`, `66 65 61` e `66 65 61` em UTF-8 sem BOM. O autoteste da higiene saiu com `0` no primeiro commit.
    - As suítes gerais tiveram 347, 391 e 426 testes aprovados, respectivamente. Dois testes de SIGTERM real foram pulados no Windows em cada execução. O motor teve 187, 231 e 266 testes aprovados. Os testes antes da implementação saíram com `1` e reprovaram 5, 32 e 31 casos, respectivamente.
    - As primeiras tentativas também detectaram perda de aspas na chamada do Git Bash (saída `2`), um parâmetro de índice não usado no lint, parênteses inválidos na fixture e o alargamento de tipos na tabela de exemplos (saída `1`). As correções precederam os respectivos commits verdes.
    - Defeitos propositais desfeitos individualmente sem commit, todos com saída `1`: V28 via `Number` (4), V29 depois das demais checagens (2), V16 sobre o texto original (3), V27 ignorando chaves (2), V12 aceitando `$.order` (2) e P10 apontando a chave (1). Os números entre parênteses são testes reprovados. Após as restaurações, o pacote saiu com `0` e 266 aprovados.
    - A busca de `JSON.parse(` no código de produção saiu com `1`, sem ocorrências. A revisão dos percursos confirmou pilhas explícitas e mensagens fixas. A suíte cobre a ordem dos erros, os limites, os ponteiros de P10/P11, configurações tipadas e `__proto__` como propriedade própria.
    - B1 da 2.1a repetido num clone descartável de `d506d8d6183ad37239a74c272c8e30918538b146` no temporário do sistema. `pnpm install --lockfile-only` saiu com `0` para os seis projetos. O lockfile ficou intacto e o importer do motor continuou ausente.
    - Fora do sandbox, com aprovação no terminal, foram executados Orca, a consulta de modelo e esforço, a instalação e as provas via Git Bash com pnpm standalone, a formatação, o staging, a higiene, os commits locais, as mutações com restauração e os clones locais no temporário do sistema. O relatório Orca registra o hash e as provas do clone do HEAD após o commit documental.
    - Docker, testes de integração, CI hospedada e operações remotas ficaram fora da execução do worker.
- **Último commit verde (ponto de retomada)** `d506d8d`, com código e provas no worktree. O relatório Orca identifica o HEAD documental provado em clone limpo.
- **Pendências, riscos e limitações** O sucesso cobre as fases 1 a 3. A 2.1c verifica a topologia e as referências entre etapas, e a 2.6a trata a ordem de P12 e o HTTP. A inspeção independente e a aprovação do Rodrigo estão pendentes.
- **Próxima ação recomendada** Inspeção independente do HEAD da branch conforme a ordem 2.1b2.
- **Estado** Em andamento.

### 2.1b2 — Inspeção e integração (04/12/2026)

- Prova do tech lead (Claude Opus 5.5) num clone limpo de **`dd30535`**, o HEAD final. Tudo saiu com 0:
    - os 7 passos do CI (`test` com 426 passados e 2 pulados), `db:check`, o autoteste da higiene e `history`;
    - `pnpm --filter @flowops/workflow-engine test`, com 266 passados.

    Nenhum commit tem BOM, e não há `JSON.parse(` em produção. Este registro fecha o achado B2-F5.

- Inspeção (Sonnet 5.5 high, observado `claude-sonnet-5-5`, sessão nova): APPROVED na primeira rodada, sem nenhum achado alto ou médio. O inspetor rastreou o algoritmo de V28 e P11 com expoentes extremos e conferiu a V16 com escapes e `-0`.
    - Os achados baixos B2-F1 a F4 vão para a ordem da 2.1c, por decisão do Rodrigo (opção 2), para não gastar uma rodada de correção.
- Publicação autorizada pelo Rodrigo: PR [#8](https://github.com/RodrigoGedam/flowops/pull/8). Os jobs `verify` (428/428) e `integration` (37/37) passaram.
- Integração aprovada pelo Rodrigo: fast-forward da `main` até `dd30535`, `history` e `index` com 0 e push. O PR #8 ficou merged, e a branch remota e o worktree foram removidos.
- Worker: Codex GPT-6.2 Sol high, com o modelo observado `gpt-6.2-sol` e esforço high.
- Último commit verde: `dd30535`.
- Estado: concluído e validado.

## 2.1c — Topologia e referências

- **Data** 04/12/2026.
- **Fase / ID da tarefa** Etapa 2, subetapa 2.1c.
- **Branch e commit** `etapa/2.1c-topologia-e-referencias`, base `36381fb`. Fase 4 em `64514630c427485ea46ef16779f166f6082733e1`, fase 5 e `validateGraph` em `fec597deab892bfda3d6d425578560374dbed189`, achados B2-F1 a F3 em `795c47265d1118fd561dd5a321642c4a5b834b86` e o caso de teste restaurado em `075db33cc149ff85d272179d6297dde345575d48`. O commit `81292d3` acrescenta o registro e as notas, e a correção da rodada 1 está em `b86fde3052f30690a1a2e39298fd7c0b24c4d748`.
- **Objetivo e critérios de aceitação** Implementar as fases 4 (V19–V25) e 5 (V26), expor o `validateGraph` e resolver B2-F1 a F4, com o aceite 1 a 9. [Ordem 2.1c](work-orders/2.1c.md)
- **Alterações realizadas** Topologia com Tarjan iterativo, referências `$steps` conferidas na árvore numerada, `validateGraph` exportado e `validateGraphStructure` fora da API pública. Literais de condição restritos às formas reconhecidas pela V12, comentários completados e testes do bloqueio ampliados. O `examples.test.ts` virou o corpus da especificação.
- **Arquivos relevantes** `packages/workflow-engine/src/validation/`, `src/index.ts`, `src/graph/limits.ts` (um comentário), o README do motor, as notas 2.1b1 e 2.1c, o índice em `docs/technical/` e este handoff.
- **Decisões e ADRs** ADRs 0006 e 0008, sem dependência nova e sem ADR novo. As decisões de 04/12/2026 estão na ordem.
- **Desvios** Os dois primeiros foram aprovados pelo tech lead por mensagem no Orca.
    - Aceite 4, segundo caso de ciclo: a ordem não dizia o tipo de `a`. Com `condition` (`e1` `"true"`, `e3` `"false"`), a lista é `[V23 a e3, V24 a e3]`. Com `transform`, é `[V19 a e3, V23 a e3, V24 a e3]`. Os dois casos têm teste.
    - B2-F2: edição de um comentário em `graph/limits.ts`, fora da tabela de arquivos.
    - A ordem previa 4 commits e a branch tem 5: o extra (`test:`) devolve o caso do G2 com a falha controlada desabilitada, que a reescrita de `examples.test.ts` tinha removido.
- **Documento técnico** [2.1c — Topologia e referências](technical/2.1c-topologia-e-referencias.md).
- **Worker e revisor** Claude Sonnet 5.5 high solicitado como worker e observado na linha de comando do processo como `--model claude-sonnet-5-5 --effort high`. Claude Opus 5.5 high solicitado como inspetor em sessão nova, sem editar. A inspeção deu APPROVED com 4 achados baixos, conforme informado pelo tech lead (rodada 1, abaixo).
- **Limitação da revisão** Por decisão do Rodrigo em 04/12/2026 (cota do Codex), a revisão não é de outro provedor: é outro modelo, em outro contexto, do mesmo provedor.
- **Comandos de validação e resultados reais**
    - No worktree em `36381fb`, `pnpm install --frozen-lockfile` e `bash scripts/check-hygiene.sh history` saíram com `0`.
    - Em cada um dos quatro commits de código e teste: `git diff --cached --check`, `format:check`, `lint`, `typecheck`, `test`, `build`, `db:check`, `index`, `identity`, `message`, `git commit -F` e `history` saíram com `0`. As mensagens são UTF-8 sem BOM.
    - Suíte geral, na ordem dos commits: 456, 548, 560 e 561 testes aprovados, com 2 de SIGTERM real pulados no Windows em cada execução. O motor teve 296, 388, 400 e 401 aprovados.
    - Os testes do B2-F1 foram rodados contra o `literals.ts` anterior: saída `1`, com 5 reprovados por V27, V28 ou V29 a mais. Nas fases 4 e 5, os testes foram escritos junto com o código, sem execução anterior à implementação.
    - Antes dos commits, o lint acusou 2 usos de `any` num teste (saída `1`) e dois fixtures meus estavam errados (um repetia uma saída; outro punha o caractere U+0000 no texto). Foram corrigidos antes dos respectivos commits.
    - Erros propositais sobre `795c472`, um de cada vez, restaurados sem commit, todos com saída `1` no teste do pacote:
        - V24 com a primeira conexão interna: 16 testes reprovados;
        - V25 apontando os nós em ciclo: 10;
        - V26 aceitando um nó de outro ramo (sem o limite `exit`): 3;
        - V19 ignorando o `sourceOutput`: 29;
        - fase 5 rodando com erros da fase 4: 2 testes reprovados por asserção, inclusive o do `[V25 a]`, e outros dois arquivos de teste caíram por falta de memória (código 134), porque a V26 não termina num grafo com ciclo.
    - Depois das restaurações, a árvore ficou limpa e o pacote saiu com `0` e 400 aprovados.
    - A busca de `JSON.parse(` no código de produção não teve ocorrências. Os `detail` são textos fixos por regra, com teste para topologia e referências.
    - As provas do aceite 1 num clone limpo do HEAD final são registradas no relatório Orca.
    - Docker, testes de integração, CI hospedada e operações remotas ficaram fora da execução do worker.
- **Último commit verde (ponto de retomada)** O HEAD final da branch, o commit `docs: record 2.1c correction round`, que sucede `b86fde3`. O relatório Orca informa o hash e as provas em clone limpo.
- **Pendências, riscos e limitações** A garantia de que a V26 recebe uma árvore é o bloqueio do pipeline. A proteção contra revisita só assegura que o percurso termina. O corpus é uma cópia dos exemplos da especificação e não se atualiza sozinho. A aprovação do Rodrigo está pendente.
- **Próxima ação recomendada** Ver o ponto de retomada: a 2.2a.
- **Estado** concluído e validado.

### 2.1c — Rodada 1 de correção (04/12/2026)

- Origem: decisão do Rodrigo (opção 1) depois da inspeção da Claude Opus 5.5 high, que deu APPROVED com 4 achados baixos. Escopo fechado.
- Worker: Claude Sonnet 5.5 high. A sessão foi retomada: a linha de comando do processo mostra `--effort high` e não tem `--model`; o ambiente da sessão informa `claude-sonnet-5-5`.
- Correções, em `b86fde3`:
    - **B1:** `numberTree` pula um vértice que já tem intervalo, com comentário didático. Um teste chama `validateReferences` direto sobre o grafo do ENG-X05. Sem a proteção, o arquivo de teste saiu com `1`, por falta de memória (código 134 no processo de teste).
    - **B2:** caso da V20 em que a primeira conexão que entra no gatilho não é a que fecha o ciclo. A lista saiu como pedida: `[V20 t e2, V23 t e4, V24 t e4]`.
    - **B3:** a comparação por ID do G09 usa o G1 da especificação em `examples.test.ts`. Ela substitui o teste de `topology.test.ts` que usava uma variante.
    - **B4:** o corpus aceita o par de substitutos e o texto de seis caracteres, escrito no JSON como `"\\u0000"`, como na ENG-V27.
- Documentação:
    - a nota 2.1b2 ganhou uma frase sobre a API, exceção à tabela da ordem autorizada pelo Rodrigo;
    - na nota 2.1c, o parágrafo sobre o bloqueio foi atualizado, porque a B1 o tornou falso. O tech lead autorizou por mensagem no Orca.
- Resultados no worktree, antes do commit `b86fde3`: `git diff --cached --check`, `format:check`, `lint`, `typecheck`, `test`, `build`, `db:check`, `index`, `identity`, `message`, `git commit -F` e `history` saíram com `0`. `test` teve 564 aprovados e 2 pulados, e o motor, 404 aprovados. Antes disso, o lint saiu com `1` por uma constante que ficou sem uso depois da B3, e ela foi removida.
- As provas do aceite 1 num clone limpo do HEAD final são registradas no relatório Orca.

### 2.1c — Inspeção e integração (04/12/2026)

- **Revisão da ordem:** a Opus 5.5 medium, chamada pelo CLI numa sessão nova e só com leitura, revisou em 2 rodadas. A primeira deu REVISE com 9 achados e a segunda deu REVISE com 4 ajustes de texto, todos aplicados. O Rodrigo aprovou a ordem, publicada em `36381fb`.
- **Decisões do tech lead durante a construção:**
    - o caso de ciclo `{a, b}` com `a → a` foi testado com `a` como condition e como transform, registrado como desvio da ordem;
    - foi autorizada a edição só do comentário em `graph/limits.ts`;
    - foi autorizada a atualização do parágrafo da nota 2.1c que ficou falso depois do B1.
- **Inspeção:** a Opus 5.5 high, com o modelo observado `claude-opus-5-5`, rodou numa sessão nova, só com leitura, sobre `81292d3`. Deu APPROVED com 4 achados baixos:
    - B1: o `numberTree` não terminava fora de uma árvore;
    - B2: faltava um teste da primeira entrada na V20;
    - B3: o G09 não usava o G1 real;
    - B4: faltavam no corpus as variantes aceitas da V27.

    O Rodrigo escolheu a opção 1, e a Sonnet corrigiu tudo numa rodada: `b86fde3` e `7176747`. A reinspeção, também da Opus high em sessão nova, deu APPROVED sem achados novos.

- **Provas do tech lead** num clone limpo de **`7176747`**. Saíram com 0:
    - os 7 passos do CI, com `test` em 564 passados e 2 pulados;
    - `db:check`, o autoteste da higiene e `history`;
    - o teste do motor, com 404 passados.

    Nenhum commit tem BOM, e não há `JSON.parse(` em produção.

- **Publicação** autorizada pelo Rodrigo no PR [#9](https://github.com/RodrigoGedam/flowops/pull/9): `verify` passou com 566/566 testes e `integration` com 37/37.
- **Integração** aprovada pelo Rodrigo: fast-forward da `main` até `7176747`, com `history` e `index` em 0, e push. O PR #9 ficou como merged, e a branch remota e o worktree foram removidos.
- **Limitação:** a construção e as revisões foram todas do Claude. Não houve revisão de outro provedor.
- **Último commit verde:** `7176747`.
- **Estado:** concluído e validado.

## 2.2a1 — Caminhos e condição

- **Data** 05/12/2026.
- **Fase / ID** Etapa 2 / 2.2a1.
- **Branch e commits** `etapa/2.2a1-caminhos-e-condicao`, criada em `e8575ea`. O último handoff da 2.1c aponta `7176747`. O Git também registra `6bcfc6d` (registro da integração) e `e8575ea` (ordem da 2.2a1). Os commits de código são `abeafd1` e `923c25e`, seguidos por este commit de documentação.
- **Objetivo e aceite** Resolver caminhos sobre `JsonValue` e avaliar a configuração tipada da condição. A [ordem aprovada](work-orders/2.2a1.md) contém os dez aceites de semântica, testes, higiene e documentação.
- **Alterações realizadas** `resolvePath` lê o input ou uma saída no mapa e distingue ausência de `null`. `evaluateCondition` implementa os oito operadores e os grupos com curto-circuito. A API pública exporta as duas funções e os tipos `PathContext`, `PathResolution` e `ConditionResult`.
- **Arquivos relevantes** `packages/workflow-engine/src/execution/`, `packages/workflow-engine/src/index.ts`, o README do motor, o índice e a nota em `docs/technical/` e este handoff.
- **Decisões e ADRs** A validação da 2.1c fornece `ConditionConfig`. A execução reutiliza a gramática dos segmentos e trabalha com valores já convertidos, conforme os ADRs 0006 e 0008. A subetapa dispensou novas dependências e ADRs.
- **Desvio da ordem** O teste adicional para `01` com índice 1 dentro do array entrou no segundo commit. No input da seção 3 o índice 1 está fora do array e o exemplo, sozinho, não reprova a conversão de `01` para `1`.
- **Documento técnico** [2.2a1 — Caminhos e condição](technical/2.2a1-caminhos-e-condicao.md).
- **Worker e revisor** Codex GPT-6.2 Sol high pedido e observado como `gpt-6.2-sol`, `high`, no registro da sessão. A inspeção independente pedida é Claude Sonnet 5.5 high. Modelo e esforço observados da inspeção aguardam a execução.
- **Comandos de validação e resultados reais**
    - No worktree, em `e8575ea`, `pnpm install --frozen-lockfile` e `bash scripts/check-hygiene.sh history` saíram com `0`.
    - Antes da implementação, o teste dirigido do resolvedor saiu com `1`, com 30 reprovados por falta de `resolvePath`. O teste dirigido da condição saiu com `1`, com 56 reprovados por falta de `evaluateCondition`. Depois das implementações, o teste dirigido do resolvedor teve 30 aprovados e o de `src/execution` teve 87, ambos com saída `0`.
    - No primeiro commit o lint inicial saiu com `1` devido ao tipo inferido de `Object.create(null)` no fixture. O ajuste preservou o protótipo nulo e a propriedade própria.
    - Nos dois commits de código, `git diff --cached --check`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm db:check`, `git commit -F` e os subcomandos `index`, `identity`, `message` e `history` saíram com `0`. A suíte geral passou de 594 para 651 aprovados, com 2 pulados no Windows em cada rodada. No segundo commit, `pnpm --filter @flowops/workflow-engine test` saiu com `0` e 491 aprovados.
    - No worktree do segundo commit, os cinco erros propositais foram aplicados um por vez e restaurados sem commit. Os testes afetados saíram com `1` em cada rodada.
        - Ler propriedades herdadas com `in` reprovou 4 testes.
        - Aceitar `01` como índice reprovou 1 teste.
        - Converter os operandos de `==` em string reprovou 1 teste.
        - Dar `true` para `!=` em caminho ausente reprovou 1 teste.
        - Usar `null` como ausência em `exists` reprovou 2 testes.
    - A busca por chamadas a `JSON.parse` e `eval` no código de produção do motor saiu com `1`, sem ocorrências. A resolução usa laço e a avaliação combina cláusulas em um nível.
    - Windows com Git Bash e pnpm standalone. As provas, o staging, os commits locais, o clone temporário e o Orca usam autorização para rodar fora do sandbox.
    - O relatório Orca do worker registra o hash deste commit e os resultados das provas no clone limpo do HEAD final. Docker, testes de integração e CI hospedada ficam fora das provas locais desta ordem.
- **Último commit verde** `923c25e` é o último commit de código verde. O HEAD com a documentação e seus resultados de verificação constam no relatório Orca.
- **Pendências, riscos e limitações** A inspeção independente e a aprovação final pelo Rodrigo estão pendentes. A 2.2a2 usa estas funções em `executeStep`.
- **Próxima ação recomendada** Inspecionar o HEAD final conforme a ordem e encaminhar o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.2a1 — Rodada 1 de correção (05/12/2026)

- **Origem e escopo** Rodrigo escolheu a opção 1 após a inspeção da Claude Sonnet 5.5 high, que informou APPROVED com quatro achados baixos. A rodada parte de `3b33113` na branch `etapa/2.2a1-caminhos-e-condicao`.
- **Worker e inspetora** Codex GPT-6.2 Sol high pedido e observado como `gpt-6.2-sol`, `high`, no registro da sessão. Claude Sonnet 5.5 high foi o modelo e esforço da inspeção informados pelo tech lead.
- **Correções em `80bd74c`**
    - F1 troca `ConditionResult` por um alias atribuível a `JsonValue`. O teste guarda o resultado de `evaluateCondition` em `Map<string, JsonValue>` e o lê por `$steps.c.result`.
    - F2 explica nos comentários a leitura só de propriedades próprias e o efeito da coerção sobre o ramo escolhido.
    - F3 cobre caminhos que continuam depois de `null` ou tentam ler tamanho e índice de uma string.
    - F4 cobre os quatro operadores ordenados com `null`, `"5"`, `true`, `[1]` e `{}`. Os limiares expõem coerção nos quatro primeiros valores. `Number({})` dá `NaN`, então um objeto vazio continua dando `false` mesmo com essa coerção.
- **Provas no worktree**
    - Com a interface anterior, `pnpm exec tsc -b packages/workflow-engine` saiu com `1` e TS2345 ao tentar gravar o resultado da condição no mapa de `JsonValue`.
    - Com as correções, os testes dirigidos de `src/execution` saíram com `0` e 111 aprovados. No commit de código, `git diff --cached --check`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm db:check`, as verificações de higiene (`index`, `identity`, `message` e `history`) e `git commit -F` saíram com `0`. A suíte geral teve 675 aprovados e 2 pulados no Windows.
    - Remover temporariamente a guarda de `null` saiu com `1` e reprovou `order.coupon.x`. Converter o operando com `Number(left)` no `<=` saiu com `1` e reprovou os quatro casos coercíveis. As duas alterações foram restauradas sem commit e `git diff --exit-code` saiu com `0`.
    - As provas ocorreram no Git Bash com pnpm standalone. Execução do pnpm, staging, commits, clone temporário e comunicação com o Orca usaram autorização fora do sandbox. O relatório Orca registra as provas do aceite 1 no clone limpo do HEAD final. Docker, integração e CI hospedada ficaram fora das provas locais.
- **Último commit verde de código** `80bd74c`. O HEAD deste handoff e o resultado das provas no clone constam também no relatório Orca.
- **Próxima ação** Reinspeção do HEAD final e aprovação do Rodrigo. Estado da 2.2a1 nesta rodada: em andamento.

### 2.2a1 — Inspeção e integração (05/12/2026)

- **Revisão da ordem:** o Codex deu APPROVED na primeira rodada, sem achados. O Rodrigo aprovou, e a ordem entrou em `e8575ea`, junto com o fim do roteamento só com o Claude.
- **Despacho:** o terminal do Codex parou na tela "Hooks need review". O Rodrigo confiou nos hooks pelo próprio terminal do worker, e o worker buscou a tarefa sozinho.
- **Inspeção:** a Sonnet 5.5 high (`claude-sonnet-5-5`), em sessão nova, inspecionou `3b33113` e deu APPROVED com 4 achados baixos:
    - F1: `ConditionResult` era uma interface, que não pode ser atribuída a `JsonValue`;
    - F2: dois comentários didáticos não explicavam o porquê;
    - F3 e F4: faltavam testes.

    O Rodrigo escolheu a opção 1. O Codex corrigiu os quatro numa rodada (`80bd74c` e `19f7081`), e a reinspeção da Sonnet deu APPROVED, sem achados novos.

- **Provas do tech lead** num clone limpo de **`19f7081`**, todas com 0:
    - os 7 passos do CI (`test`: 675 aprovados e 2 pulados);
    - `db:check`, o autoteste da higiene e `history`;
    - o teste do motor, com 515 aprovados.

    Nenhum commit tem BOM, e não há `JSON.parse(` nem `eval(` em produção.

- **Publicação**, autorizada pelo Rodrigo: PR [#10](https://github.com/RodrigoGedam/flowops/pull/10), com `verify` em 677/677 e `integration` em 37/37.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `19f7081`, `history` e `index` com 0, e push. O PR #10 ficou merged, e a branch remota e o worktree foram removidos.
- **Worker:** Codex GPT-6.2 Sol high, pedido e observado.
- **Último commit verde:** `19f7081`.
- **Estado:** concluído e validado.

## 2.2a2 — Transformação, saída e executeStep

- **Data** 05/12/2026.
- **Fase / ID** Etapa 2 / 2.2a2.
- **Branch e commits** `etapa/2.2a2-transformacao-e-execucao`, criada em `9d112b4`. O handoff anterior aponta `19f7081`. O Git também registra `720f5c1`, com a integração 2.2a1, e `9d112b4`, com a ordem 2.2a2. Os commits de código são `c7a6e00` (métricas e saída), `6ceef02` (transformação) e `dd31569` (execução e API), seguidos por este commit de documentação.
- **Objetivo e aceite** Executar um nó tipado e devolver uma saída validada ou um código de falha. A [ordem aprovada](work-orders/2.2a2.md) define os 11 aceites, entre eles o isolamento da cópia e a detecção dos cinco erros propositais.
- **Alterações realizadas** Métricas iterativas sobre `JsonValue`, mapeamento com a primeira ausência em ordem de enumeração, checagem e cópia iterativa de saída, `executeStep`, `isRetryableStepError` e tipos públicos.
- **Arquivos relevantes** `packages/workflow-engine/src/execution/`, `packages/workflow-engine/src/index.ts`, README do motor, nota e índice em `docs/technical/` e este handoff.
- **Decisões e ADRs** A execução usa o grafo convertido pelo leitor e pela validação dos ADRs 0006 e 0008. O `mapping` segue a ordem de enumeração do objeto recebido. O tamanho compacto é medido em bytes UTF-8 antes de copiar os contêineres.
- **Desvios da ordem** Nenhum.
- **Documento técnico** [2.2a2 — Transformação, saída e executeStep](technical/2.2a2-transformacao-e-execucao.md).
- **Worker e revisor** Codex GPT-6.2 Sol high pedido e observado como `gpt-6.2-sol`, `high`, nos argumentos do processo. A inspeção independente pedida é Claude Sonnet 5.5 high. Modelo e esforço observados da inspeção aguardam execução.
- **Comandos de validação e resultados reais**
    - No worktree em `9d112b4`, `pnpm install --frozen-lockfile`, `bash scripts/check-hygiene.sh history` e `pnpm --filter @flowops/workflow-engine test` saíram com `0`. O motor tinha 515 testes aprovados.
    - Antes da implementação, `pnpm exec vitest run` nos arquivos novos saiu com `1` em cada passo. As duas primeiras suítes pararam por módulo ausente. Na terceira, 38 testes reprovaram por falta das funções exportadas. Depois das implementações, os arquivos de métricas e saída, transformação e execução passaram com `0` e 21, 9 e 38 testes aprovados, respectivamente.
    - Nos três commits de código, `git add`, `git diff --cached --check`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm db:check`, a higiene (`index`, `identity`, `message`, `history`) e `git commit -F` saíram com `0`. Em cada commit a mensagem foi conferida em UTF-8 sem BOM. A suíte geral teve 696, 705 e 743 aprovados e 2 pulados em cada rodada de Windows.
    - Os cinco erros propositais foram aplicados um por vez e restaurados sem commit. `pnpm exec vitest run` com filtro para os testes correspondentes saiu com `1` para cada erro.
        - Medir tamanho antes da profundidade reprovou 1 teste.
        - Contar caracteres em lugar de bytes reprovou 1 teste.
        - Devolver a saída sem cópia profunda reprovou 1 teste.
        - Usar `attempt < n` reprovou 2 testes.
        - Apontar o último campo ausente reprovou 1 teste.
    - Depois da restauração, `git diff --exit-code` e `pnpm --filter @flowops/workflow-engine test` saíram com `0`, com 583 testes aprovados no pacote. A busca por `JSON.parse` e `eval` em produção saiu com `1`, sem ocorrências. A revisão do código novo confirmou que as travessias e a cópia são iterativas.
    - As provas do pnpm standalone, staging, commits locais e clone de prova em diretório temporário usam Git Bash com autorização para rodar fora do sandbox. O relatório Orca do worker registra o hash deste commit documental e os resultados do clone limpo desse HEAD. A CI hospedada e os testes de integração com Docker ficam fora da prova local desta ordem.
- **Último commit verde** `dd31569` é o último commit de código verde. O relatório Orca registra o resultado das provas do HEAD com este handoff.
- **Pendências, riscos e limitações** Inspeção independente e aprovação final do Rodrigo pendentes. A 2.2b aplica a decisão de retentativa e o roteamento das conexões.
- **Próxima ação recomendada** Inspecionar o HEAD final conforme a ordem e encaminhar o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.2a2 — Rodada 1 de correção (05/12/2026)

- **Origem e escopo** Rodrigo aprovou a primeira rodada após a inspeção de `b561a3b` dar APPROVED com dois achados baixos de documentação. A correção parte desse commit na branch `etapa/2.2a2-transformacao-e-execucao`.
- **Worker e inspetora** Codex GPT-6.2 Sol high pedido e observado como `gpt-6.2-sol`, `high`, no registro da sessão. A inspeção foi informada no despacho como Claude Sonnet 5.5 high.
- **R1** Os comentários de `output.ts` e `json-metrics.ts` explicam o risco de estouro da pilha, a precedência de T09 e a recusa iterativa no primeiro contêiner acima do limite.
- **R2** A [nota técnica](technical/2.2a2-transformacao-e-execucao.md) descreve as dependências, o ponto de extensão, as alternativas de métricas e cópia e os limites do contrato.
- **Verificação** `git diff --check` saiu com `0`. A comparação com `b561a3b`, excluindo comentários de linha, confirmou a igualdade dos dois arquivos TypeScript. As provas com pnpm standalone, o staging, o commit local e o clone temporário usam Git Bash autorizado fora do sandbox. O relatório Orca registra a higiene, o hash e os resultados no clone limpo do HEAD desta rodada.
- **Último commit verde de código** `dd31569`. Este commit de correção trata os dois achados em comentários e documentação. A regra de produção e os testes permanecem iguais.
- **Próxima ação** Reinspeção do HEAD desta rodada e encaminhamento ao Rodrigo. A subetapa permanece em andamento até a aprovação final.

### 2.2a2 — Inspeção e integração (05/12/2026)

- **Revisão da ordem:** o Codex revisou a ordem e o Rodrigo a aprovou. Ela entrou em `9d112b4`.
- **Cota:** a cota do Codex acabou depois de `dd31569`, com a documentação já no índice. O Rodrigo escolheu esperar o reset e manter o Sol high. Depois do reset, o worker retomou sozinho, sem perder o estado.
- **Inspeção:** a Sonnet 5.5 high (`claude-sonnet-5-5`), em sessão nova, inspecionou `9d112b4..b561a3b` e deu APPROVED, sem defeito de correção, de contrato ou de segurança. Ela deixou 2 achados baixos de documentação:
    - R1: o comentário da T09 não dava o motivo;
    - R2: faltavam na nota técnica a estrutura, os trade-offs e as limitações do plano §9.

    O Rodrigo aprovou a rodada 1. O Codex corrigiu os dois em `8dbef6e`, só em comentários e documentação. A reinspeção da Sonnet, em sessão nova, deu APPROVED, sem achados.

- **Provas do tech lead** num clone limpo de `b561a3b` e de novo no clone limpo de **`8dbef6e`**, todas com 0:
    - os 7 passos do CI (`test`: 743 aprovados e 2 pulados);
    - `db:check`, o autoteste da higiene e `history`;
    - o teste do motor, com 583 aprovados.

    Nenhum commit tem BOM, e não há `JSON.parse(` nem `eval(` em produção. Os 5 erros propositais, conforme o relatório do worker, saíram com 1 no teste certo.

- **Publicação**, autorizada pelo Rodrigo: PR [#11](https://github.com/RodrigoGedam/flowops/pull/11), com `verify` e `integration` passando.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `8dbef6e`, `history` e `index` com 0, e push. O PR #11 ficou merged, e a branch remota e o worktree foram removidos.
- **Worker:** Codex GPT-6.2 Sol high, pedido e observado.
- **Último commit verde:** `8dbef6e`.
- **Estado:** concluído e validado.

## 2.2b — Estados e planejamento

- **Data** 05/12/2026.
- **Fase / ID** Etapa 2 / 2.2b.
- **Branch e commits** `etapa/2.2b-estados-e-planejamento`, criada sobre a `main` em `5a6101c`, após a integração da 2.2a2. Os commits são `2a42338` (transições), `02a6c92` (planejamento), `87b9ee3` (retentativa) e `161effd` (simulação), seguidos por este commit de documentação.
- **Objetivo e aceite** Verificar transições, planejar sucessor, descartes e término, e decidir retentativas com espera determinística para uma amostra injetada. A [ordem aprovada](work-orders/2.2b.md) define os dez aceites.
- **Alterações realizadas** Três funções de planejamento, validadores de transição, tabela de falhas e decisão de retentativa. Uma simulação em memória usa a API pública com `executeStep` e verifica a S15 após disparo, captura e desfecho.
- **Arquivos relevantes** `packages/workflow-engine/src/state/`, a entrada pública `src/index.ts`, o README do pacote, a nota e o índice em `docs/technical/` e este handoff.
- **Decisões e ADRs** A validação já garante a topologia de árvore. O plano usa essa garantia para visitar somente a subárvore descartada e ordenar os descartes por ID. A política de retentativa consome uma amostra injetada e devolve só o atraso em milissegundos. Aplicam-se os ADRs 0006 e 0008.
- **Desvios da ordem** Nenhum.
- **Documento técnico** [2.2b — Estados e planejamento](technical/2.2b-estados-e-planejamento.md).
- **Worker e revisor** Codex GPT-6.2 Sol high pedido e observado nos argumentos do processo como `gpt-6.2-sol` e `high`. A inspeção independente pedida é Claude Sonnet 5.5 high em sessão nova. Modelo e esforço observados da inspeção aguardam execução.
- **Comandos de validação e resultados reais**
    - O worktree começou limpo em `5a6101c`. `pnpm install --frozen-lockfile`, `bash scripts/check-hygiene.sh history` e `pnpm --filter @flowops/workflow-engine test` saíram com `0`. O motor tinha 583 testes aprovados.
    - Os testes dirigidos saíram com `1` antes das APIs novas. O primeiro teste de transições teve 14 falhas, o de planejamento teve 10 falhas e 3 aprovações antes de especificar os erros esperados, e o de retentativa teve 21 falhas. Com as APIs, os testes dirigidos saíram com `0` e tiveram 14, 13 e 21 aprovados. A simulação teve 9 aprovados com `0`.
    - Nos quatro commits anteriores a este handoff, `git add`, `git diff --cached --check`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm db:check`, higiene (`index`, `identity`, `message` e `history`) e `git commit -F` saíram com `0`. A suíte geral teve 757, 770, 791 e 800 aprovados, com 2 pulados em cada rodada no Windows. As quatro mensagens passaram na verificação de UTF-8 sem BOM e com LF.
    - Em clone temporário limpo de `161effd`, os cinco erros propositais reprovaram o teste correspondente, um por vez. Aceitar `queued → succeeded`, descartar só o filho direto, usar `2^(attempt−1)`, retentar na 4ª tentativa e tornar `output_too_large` retentável saíram com `1` cada. Após restaurar os arquivos, `git diff --exit-code` saiu com `0`, a árvore ficou limpa e `pnpm --filter @flowops/workflow-engine test` saiu com `0` e 640 aprovados.
    - A busca por chamadas proibidas em `src/state/` saiu com `1`, sem ocorrência. A inspeção do código confirmou percursos iterativos. As provas usaram Git Bash e pnpm standalone, com autorização fora do sandbox para pnpm, staging, commits locais, clone de prova e provas nele. A comunicação com o Orca e a leitura dos argumentos de modelo e esforço também usaram autorização fora do sandbox.
- **Último commit verde** `161effd` é o último commit de código e testes provado. O relatório `worker_done` registra o hash do HEAD com a documentação e os resultados do clone limpo desse HEAD.
- **Pendências, riscos e limitações** Inspeção independente e aprovação final do Rodrigo pendentes. A prova da 2.2b usa o motor em memória. CI hospedada e integração com Docker seguem fora das provas locais desta ordem.
- **Próxima ação recomendada** O tech lead reproduz as provas, encaminha o HEAD para inspeção independente e apresenta o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.2b — Rodada 1 de correção (05/12/2026)

- **Origem e escopo** A inspeção de `00e3ec6` teve resultado APPROVED com cinco achados baixos. O Rodrigo aprovou corrigir os cinco em um único commit na branch `etapa/2.2b-estados-e-planejamento`.
- **Worker e inspetora** Codex GPT-6.2 Sol high pedido na ordem, observado como `gpt-6.2-sol` e `high` no contexto da sessão. O despacho informa que a inspeção foi feita pela Claude Sonnet 5.5 high, conforme o modelo e o esforço pedidos.
- **R22B-01 e R22B-05** A nota técnica documenta a extensão para nós com várias saídas, novos códigos de falha e novos estados ou transições. Ela atribui a fórmula e as janelas à J10 e o arredondamento para milissegundo inteiro à ordem 2.2b.
- **R22B-02 e R22B-03** Os comentários explicam a criação com `from = null`, o estado reservado `canceled`, a recaptura após expirar o lease e a remoção de candidatos a raiz. A tabela de retentativa distingue as falhas determinísticas, a falha imediata com a flag desligada e o esgotamento das quatro tentativas.
- **R22B-04** Uma travessia iterativa a partir do gatilho verifica se todo nó é alcançável. O teste cobre o gatilho isolado `t` e o ciclo `a → b → a`.
- **Verificação** O teste dirigido do ciclo saiu com `1` antes da correção, pois a chamada aceitava o grafo. Com a correção, as quatro suítes de estado saíram com `0` e 58 testes aprovados. `pnpm typecheck` saiu com `0`. O pnpm standalone, o staging, o commit e o clone de prova usam Git Bash autorizado fora do sandbox. O `worker_done` registra o hash e os resultados do clone limpo, incluindo os cinco erros propositais.
- **Ponto de retomada** `00e3ec6` é a base provada da rodada. O hash deste commit e a prova do novo HEAD ficam no relatório do Orca.
- **Próxima ação** Reinspecionar o novo HEAD e encaminhar o resultado ao Rodrigo. A subetapa segue em andamento até a aprovação final.

### 2.2b — Inspeção e integração (05/12/2026)

- **Revisão da ordem:** o Codex revisou a ordem em 3 rodadas.
    - Na rodada 1, achou R1 (alto): `Math.round` leva o maior `u` a exatamente 2.400, 4.800 e 9.600 ms, então as janelas ficaram fechadas. Achou também R2 (médio): a cadeia de 3 nós não tinha 2 descendentes, e o caso passou a usar 4 nós.
    - Na rodada 2, achou R3 (médio): o hash final não cabe no handoff e vai no `worker_done`.
    - Na rodada 3, deu APPROVED. O Rodrigo aprovou a ordem, que entrou em `5a6101c`.
- **Inspeção:** a Sonnet 5.5 high (`claude-sonnet-5-5`), em sessão nova, inspecionou `5a6101c..00e3ec6` e deu APPROVED, sem defeito de comportamento, com 5 achados baixos (R22B-01 a 05).
    - O Rodrigo aprovou a rodada 1. O Codex corrigiu os cinco em `fba1ab7`, incluindo a detecção de ciclo solto no `createExecutionPlan`.
    - A reinspeção da Sonnet, em sessão nova, deu APPROVED, sem achados.
- **Provas do tech lead** num clone limpo de `00e3ec6` e de novo no clone limpo de **`fba1ab7`**, todas com 0:
    - os 7 passos do CI (`test`: 801 aprovados e 2 pulados);
    - `db:check`, o autoteste da higiene e `history`;
    - o teste do motor, com 641 aprovados.

    Nenhum commit tem BOM. Não há `JSON.parse`, `eval`, `Math.random` nem leitura de relógio em `src/state/` de produção. Pelo relatório do worker, os 5 erros propositais reprovaram exatamente um teste cada, antes e depois da correção.

- **Publicação**, autorizada pelo Rodrigo: PR [#12](https://github.com/RodrigoGedam/flowops/pull/12), com `verify` e `integration` passando.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `fba1ab7`, `history` e `index` com 0, e push. O PR #12 ficou merged, e a branch remota e o worktree foram removidos.
- **Worker:** Codex GPT-6.2 Sol high, pedido e observado.
- **Último commit verde:** `fba1ab7`.
- **Estado:** concluído e validado.

## 2.3a — Schema e constraints

- **Data** 06/12/2026.
- **Fase / ID** Etapa 2 / 2.3a.
- **Branch e commits** `etapa/2.3a-schema-e-constraints`, criada sobre a `main` em `026aa02`. Os commits são `5631457` (schema, migrations e remoção da canária), `f348564` (testes de constraints e de imutabilidade) e `2ec5f5e` (comparação de catálogo), seguidos por este commit de documentação.
- **Objetivo e aceite** Criar as seis tabelas do MVP com as invariantes no próprio banco (FKs compostas por organização, `CHECK`, versão imutável, rascunho em `text` e versão em `jsonb`), remover a tabela canária e ampliar a comparação de catálogo (R2-04 e R2-05). A [ordem aprovada](work-orders/2.3a.md) define os doze aceites.
- **Alterações realizadas**
    - `src/schema/tables.ts` substitui o `src/schema.ts`; `drizzle.config.ts` e `check-migrations.ts` apontam para ele.
    - `0001_create_workflow_and_execution_schema` (gerada pelo `drizzle-kit`) remove `database_canary` e cria tabelas, únicas, FKs, índices e `CHECK`. `0002_add_version_immutability_and_reprocess_fk` (`generate --custom`) cria a FK de `reprocessed_from` com `ON DELETE SET NULL (reprocessed_from)`, a função `workflow_versions_reject_change()` e dois triggers (`IM001`). A `0000` não foi tocada.
    - `schema-constraints.integration.test.ts` (78 testes) e `schema-catalog.integration.test.ts` (29 testes, com a comparação ampliada, a lista dos objetos da migration própria, 14 adulterações e o caso do enum).
    - `migrate.integration.test.ts` e `database.integration.test.ts` sem a canária.
    - README do pacote, nota técnica e índice atualizados.
- **Arquivos relevantes** `packages/database/` (`src/schema/tables.ts`, `migrations/0001*` e `0002*`, `drizzle.config.ts`, `src/check-migrations.ts` e os três testes de integração), `docs/technical/2.3a-schema-e-constraints.md`, `docs/technical/README.md` e este handoff.
- **Decisões e ADRs** Sem ADR novo e sem dependência nova. Aplicam-se os ADRs 0005, 0006 e 0008. Decisões na [nota técnica](technical/2.3a-schema-e-constraints.md).
- **Troca nos testes de `migrate.integration.test.ts`** As duas checagens "nada foi aplicado" (antes nas linhas 313 e 455) deixaram de olhar só `database_canary` e passaram a exigir a ausência de `public.database_canary` e de `public.organizations` (`noMigratedTables`). Dois testes de sanidade provam a checagem: ela vê `organizations` num banco migrado e detecta a canária criada sozinha.
- **Desvios da ordem**
    - O `drizzle-kit generate` pergunta se cada tabela nova é uma criação ou a renomeação da canária removida, e exige um terminal para responder. Gerei a `0001` com um pré-carregador local de Node (fora do repositório, no diretório temporário da sessão) que simula o terminal e responde "criar". A migration gerada é a saída normal do gerador; o `db:check` confere que o snapshot bate com o schema.
    - `executions` tem um índice só, `executions_version_idx (organization_id, workflow_id, version_id)`, que serve às duas FKs compostas (a primeira é prefixo da segunda). A regra da ordem (índice com as colunas da FK no início) fica atendida; não há um índice separado só para a primeira.
    - Testes além dos pedidos: o que confere as seis tabelas e a ausência da canária, o que exige que todo `CHECK` do schema tenha um caso recusado, a quarta variação do enum (mesmo nome em outro schema) e as 14 adulterações aplicadas em transação.
    - `FL001` ficava na faixa de classes que o SQL reserva ao padrão (a letra `F`); o PostgreSQL não usa a classe `FL`. A ordem foi aprovada com `FL001`; o Rodrigo trocou o código por `IM001` na rodada de correção 1 (veja abaixo).
- **Documento técnico** [2.3a — Schema e constraints](technical/2.3a-schema-e-constraints.md), listado em `docs/technical/README.md`.
- **Worker e revisor** Claude Sonnet 5.5 high pedido (ordem); observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão. Inspetor previsto: GPT-6.2 Sol high, em sessão nova; ainda não executado.
- **Comandos de validação e resultados reais**
    - Antes dos três commits de código, `index`, `identity` e `message` saíram com 0; depois de cada commit, `history` saiu com 0 (leva cerca de 70 s no Windows). As mensagens começam sem BOM. A formatação usou `bash scripts/format-check.sh --write -- <arquivos>`, `git add` de novo e `pnpm format:check` com 0.
    - Clone limpo (diretório temporário do sistema, com `cp .env.example .env`) de **`2ec5f5e`**, o último commit de código, todos com 0: `pnpm install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (801 aprovados e 2 pulados), `build`, `db:check`, o autoteste da higiene e `history`. `test:integration`: 142 aprovados e 3 pulados (os três de link simbólico, que rodam no CI Linux e já eram pulados antes). No projeto Compose `flowops-proof-2-3a`: `up -d --wait`, `db:migrate` duas vezes (seis tabelas, sem a canária) e `down -v`, todos com 0, sem contêiner nem volume restante.
    - Erros propositais no catálogo, feitos em migration editada à mão e desfeitos com `git checkout`, rodando `schema-catalog.integration.test.ts` (saída 1 em cada): remover o `CHECK` `executions_status_check` (3 falhas); acrescentar `'canceled'` à lista desse `CHECK` (1); remover a FK `executions_version_fk` (2); trocar o `CASCADE` de `execution_steps_execution_fk` por `NO ACTION` (1); remover o índice `step_attempts_step_idx` (2); remover o trigger `workflow_versions_immutable_row_trg` (3); trocar o corpo da função por `RETURN OLD` mantendo os triggers (1).
    - Não executados: `gh pr checks` e `pnpm audit`. Nada de push, PR ou merge.
- **Último commit verde** `2ec5f5e` é o último commit de código provado. O `worker_done` registra o hash do HEAD com a documentação e os resultados do clone limpo desse HEAD.
- **Pendências, riscos e limitações**
    - Inspeção independente e aprovação final do Rodrigo pendentes.
    - Para a 2.4a e a 3.4b: o Drizzle grava um `null` do JavaScript como `NULL` do SQL. O disparo precisa gravar o JSON `null` em `executions.input`, e o reprocessamento (ENG-R02) precisa copiá-lo em SQL; as duas ordens devem prever um teste com input `null`.
    - Para a 2.3b: o `src/errors.ts` só aceita SQLSTATE de uma lista; `IM001` ainda não está nela. `23503`, `23505` e `23514` trazem o nome da restrição em `error.constraint`.
    - Testes das próximas subetapas não limpam o banco com `TRUNCATE`: o trigger da versão recusa `TRUNCATE ... CASCADE`.
    - A comparação de catálogo depende do formato de `pg_get_triggerdef` e `pg_get_indexdef` do PostgreSQL 18.7.
- **Próxima ação recomendada** O tech lead reproduz as provas num clone descartável, encaminha o HEAD para a inspeção independente e apresenta o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.3a — Rodada 1 de correção (06/12/2026)

- **Origem e escopo** A inspeção do GPT-6.2 Sol high deu REVISE, com 2 achados médios e 3 baixos. O Rodrigo aprovou a rodada em 06/12/2026 e decidiu, além disso, trocar o SQLSTATE. Um único commit, `fix: address 2.3a inspection findings`, sobre `13f03aa`. O escopo é fechado nos cinco achados e na troca do código.
- **FLOW-23A-01 (médio)** O `applyMigrations` fixou `SET search_path TO public, pg_catalog` (corrigido na rodada 2: só `public`) na conexão dedicada, sob a trava, e faz `RESET search_path` antes de soltar a conexão. A `0000` não foi editada. O teste novo cria um schema com o nome do papel num banco vazio e confere que as seis tabelas ficam em `public`; sem a correção ele reprova (saída 1).
- **FLOW-23A-02 (médio)** A comparação de FKs inclui `conenforced`, `convalidated`, `confmatchtype`, `condeferrable` e `condeferred`. Três adulterações em transação reprovam: `executions_version_fk` `NOT ENFORCED`, a FK de `reprocessed_from` com `MATCH FULL` e uma FK adiável.
- **FLOW-23A-03 (baixo)** A função de imutabilidade é comparada pela definição inteira de `pg_get_functiondef`, com a chave `schema.nome(argumentos)`; os triggers, por `schema.tabela.nome`. As funções e os triggers de qualquer schema fora dos do sistema entram na comparação. Adulterações novas: `ALTER FUNCTION ... SET search_path` e uma função a mais em outro schema.
- **FLOW-23A-04 (baixo)** O enum do R2-04 é resolvido também em colunas de array (percorre o `baseColumn` do `PgArray`); o tipo do elemento é qualificado e posto entre aspas antes das dimensões. Quatro casos novos: igual (1 e 2 dimensões), valores diferentes, enum ausente e enum homônimo de outro schema.
- **FLOW-23A-05 (baixo)** A leitura de índices só exclui os que sustentam uma restrição `p`, `u` ou `x` da própria tabela (`conrelid` igual ao da tabela). Um índice único independente, alvo de uma FK, continua na comparação; dois testes cobrem o caso declarado e o não declarado.
- **SQLSTATE** `FL001` foi trocado por `IM001`, da classe `IM`, na faixa (I a Z) que o padrão SQL deixa para implementações. A ordem foi aprovada com `FL001`; a troca é desta rodada, por decisão do Rodrigo. Como a `0002` ainda não saiu da branch nem foi aplicada a um banco persistente, ela foi editada no próprio arquivo, sem migration nova. O snapshot `0002_snapshot.json` não mudou (o SQL não entra nele). Atualizados: a `0002`, `schema-constraints.integration.test.ts`, o teste de catálogo, a nota técnica e este handoff. O `work-orders/2.3a.md` continua com `FL001`, por ser fora dos arquivos da ordem.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high`.
- **Verificação** O hash do commit e a prova do novo HEAD, em clone limpo, ficam no `worker_done`. O `test:integration` local saiu com 0 (154 aprovados e 3 pulados).
- **Estado** em andamento, aguardando a reinspeção e a aprovação do Rodrigo.

### 2.3a — Rodada 2 de correção (06/12/2026, a última)

- **Origem e escopo** A reinspeção do GPT-6.2 Sol high deu FLOW-23A-02 a 05 e a troca para `IM001` como resolvidos e deixou dois pontos do FLOW-23A-01. O Rodrigo aprovou a rodada. Um único commit, `fix: keep pg_catalog first in the migration search path`, sobre `571fc67`. Escopo fechado nesses dois pontos.
- **FLOW-23A-01A (médio)** A instrução da rodada 1 estava errada: com `public, pg_catalog`, a ordem escrita vale, e uma `public.now()` preexistente sombrearia a nativa nos defaults `created_at`. O `applyMigrations` agora usa `SET search_path TO public`: sem o `pg_catalog` na lista, o PostgreSQL o consulta primeiro, e `public` segue como schema de criação. Comentário, nota técnica e este handoff foram corrigidos. O teste novo cria uma `public.now()` com a mesma assinatura e retorno antes das migrations e confere que nenhum default depende dela e que o valor gravado vem do relógio. Com `public, pg_catalog` ele reprova (saída 1); com `public` passa.
- **FLOW-23A-01B (médio, só documentação)** Decisão do Rodrigo: sem código e sem editar a `0000`. O README do pacote e a nota técnica explicam o sintoma (`42P01` na `0001`), a causa (canária no schema homônimo do papel, criada antes do `search_path` fixo) e a saída (recriar o banco local, ou `ALTER TABLE <schema>.database_canary SET SCHEMA public` e rodar o `db:migrate` de novo).
- **Resultado real da confirmação** Num banco descartável (projeto Compose isolado `flowops-proof-2-3a`, clone temporário do código novo): criei o schema `flowops` (o papel), apliquei só a `0000` com o `search_path` padrão do servidor (pelo migrator do Drizzle, com um journal de uma entrada, igual ao runner antigo) e a canária foi para `flowops.database_canary`. O `pnpm db:migrate` saiu com 1 (`etapa: aplicação, código: 42P01`). **Sem mudança parcial:** depois da falha só existiam `flowops.database_canary` e a tabela de controle, com 1 registro no histórico. Depois de `ALTER TABLE flowops.database_canary SET SCHEMA public`, o `pnpm db:migrate` saiu com 0, com as seis tabelas em `public` e 3 registros no histórico; uma terceira execução saiu com 0. Foi como esperado; nada diferente.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high`.
- **Verificação** O hash do commit e a prova do novo HEAD em clone limpo ficam no `worker_done`.
- **Estado** em andamento, aguardando a reinspeção final e a aprovação do Rodrigo.

### 2.3a — Exceção do tech lead após a rodada 2 (06/12/2026)

- **Origem:** a reinspeção final do GPT-6.2 Sol high, em `df4a706`, aprovou a correção do FLOW-23A-01A e deixou um achado alto, só de documentação (FLOW-23A-01B-COMPOSE). O README sugeria `docker compose down -v` sem identificar o projeto, o que poderia apagar o volume de outro banco local.
- **Decisão do Rodrigo:** com as 2 rodadas esgotadas, o tech lead (Claude Opus 5.5) corrige só esse parágrafo, sem nova rodada do worker, e o Codex confere o commit.
- **Primeira correção (`3ea1946`):** o `ALTER TABLE ... SET SCHEMA public` virou a saída padrão, e recriar o banco ficou restrito a um banco descartável, com `-p` explícito. O Codex manteve o achado alto: o `down -v` apaga a instância inteira, inclusive outros bancos do mesmo volume.
- **Segunda correção, também autorizada pelo Rodrigo:** a opção de recriar o banco saiu do parágrafo, e o `ALTER TABLE` é a única saída. As outras duas menções a `down -v` no README, anteriores à 2.3a, ganharam `-p <projeto>` e o aviso de que o comando apaga todos os bancos do volume.
- **Provas do tech lead** num clone limpo de `df4a706`, todas com 0: os 7 passos do CI (`test`: 801 aprovados e 2 pulados), `db:check`, `test:integration` (155 aprovados e 3 pulados), o autoteste da higiene, `history` e `db:migrate` duas vezes num projeto Compose isolado, sem restos.
- **Estado:** em andamento, aguardando a conferência do Codex e a aprovação do Rodrigo.

### 2.3a — Inspeção e integração (06/12/2026)

- **Revisão da ordem:** Opus 5.5 medium em 3 rodadas (05/12) e Codex em 3 rodadas (06/12), as duas com APPROVED na terceira. O Rodrigo aprovou a ordem, que entrou em `026aa02`.
- **Inspeção:** GPT-6.2 Sol high, sempre em sessão nova:
    - `13f03aa`: REVISE, com 2 achados médios e 3 baixos, corrigidos em `571fc67`, junto com a troca de `FL001` por `IM001`;
    - `571fc67`: REVISE, com 2 médios sobre o `search_path`, tratados em `df4a706`. Um deles veio de uma instrução errada do tech lead (`public, pg_catalog`);
    - `df4a706`: REVISE, com 1 alto só de documentação. O tech lead o corrigiu em `3ea1946` e `106adc2`, por exceção autorizada pelo Rodrigo;
    - `106adc2`: APPROVED, sem achados.
- **Provas do tech lead:** a última bateria completa foi no clone limpo de `df4a706`, registrada na seção anterior. Depois dele só mudaram o README do pacote e este arquivo.
- **Publicação**, autorizada pelo Rodrigo: PR [#13](https://github.com/RodrigoGedam/flowops/pull/13), com `verify` e `integration` passando em `106adc2`.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `106adc2`, `history` e `index` com 0, e push. O PR #13 ficou merged, e a branch remota e o worktree foram removidos.
- **Worker:** Claude Sonnet 5.5 high, pedido e observado.
- **Último commit verde:** `106adc2`.
- **Estado:** concluído e validado.

## 2.3b — Publicação e arquivamento

- **Data** 06/12/2026.
- **Fase / ID** Etapa 2 / 2.3b.
- **Branch e commits** `etapa/2.3b-publicacao-e-arquivamento`, criada sobre a `main` em `0e60e62`. Os commits são `909825a` (dependência do motor, `publishGraph`, `archiveWorkflow`, `IM001` e testes), `8a47849` (`publishDraft` e testes de concorrência) e `bfa6bcb` (seed e testes), seguidos por este commit de documentação.
- **Objetivo e aceite** Criar as operações de banco que publicam um grafo já lido, publicam o rascunho e arquivam um workflow, com a trava e a ordem de comandos da ENG-P15 e P21, e um seed fictício que publica o G1 pelo mesmo caminho. A [ordem aprovada](work-orders/2.3b.md) define os treze aceites.
- **Alterações realizadas**
    - `packages/database/src/operations/`: `workflow-lock.ts` (transação em `READ COMMITTED` explícito e trava `FOR UPDATE` filtrada por organização), `publish.ts` (`publishGraph`, `publishDraft` e a função interna `publishLocked`), `archive.ts`, `seed.ts`, `results.ts`, `index.ts`, `integration-fixtures.ts` e três arquivos de teste de integração (`publish`, 16 testes; `concurrency`, 6; `seed`, 4).
    - `errors.ts` e `errors.test.ts`: `IM001` na lista de SQLSTATE conhecidos.
    - `package.json` (dependência `@flowops/workflow-engine` e subcaminho `./operations`), `tsconfig.json` (`references`) e `pnpm-lock.yaml`.
    - README do pacote, nota técnica e índice.
- **Arquivos relevantes** `packages/database/` (`src/operations/`, `src/errors.ts`, `src/errors.test.ts`, `package.json`, `tsconfig.json`, `README.md`), `pnpm-lock.yaml`, `docs/technical/2.3b-publicacao-e-arquivamento.md`, `docs/technical/README.md` e este handoff.
- **Decisões e ADRs** Sem ADR novo e sem dependência externa nova. Aplicam-se os ADRs 0005, 0006 e 0008. As decisões estão na [nota técnica](technical/2.3b-publicacao-e-arquivamento.md).
- **Desvios da ordem**
    - No `pnpm-lock.yaml`, além da entrada `@flowops/workflow-engine` do `packages/database`, o pnpm acrescentou o importador `packages/workflow-engine: {}`, que ele passa a listar por ser referenciado. Nenhum pacote externo mudou.
    - Exportações além das pedidas: `PublishGraphInput`, `PublishDraftInput`, `ArchiveWorkflowInput`, os tipos de cada recusa e o tipo `Database`. O `seedLocalData` devolve `void`. O texto do G1 do seed (`SEED_GRAPH`) é exportado pelo módulo `seed.ts`, para o teste, mas não pelo `index.ts`.
    - Os testes do seed, cujos IDs são fixos, e o teste em `repeatable read` usam bancos próprios criados com `CREATE DATABASE` dentro do contêiner do Testcontainers e migrados com `applyMigrations`, em vez de um contêiner por caso.
    - Testes além dos pedidos: o `publishGraph` não altera a linha do workflow; o publishDraft recusa como `workflow_archived` o rascunho ilegível de um workflow arquivado; o seed confere o rascunho, o `draft_layout` e a versão 1.
    - Ao preparar os erros propositais, tentei restaurar um arquivo com `git checkout --` antes do commit do passo 2; o modo automático bloqueou o comando, que teria apagado o `publishDraft` ainda não commitado. Nada se perdeu: commitei o passo 2 e fiz cada erro proposital com edição e desfiz com edição.
- **Documento técnico** [2.3b — Publicação e arquivamento](technical/2.3b-publicacao-e-arquivamento.md), listado em `docs/technical/README.md`.
- **Worker e revisor** Claude Sonnet 5.5 high pedido (ordem); observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão. Inspetor previsto: GPT-6.2 Sol high, em sessão nova; ainda não executado.
- **Comandos de validação e resultados reais**
    - Antes dos três commits de código, `index`, `identity` e `message` saíram com 0; depois de cada commit, `history` saiu com 0. As mensagens foram escritas sem BOM. A formatação usou `bash scripts/format-check.sh --write -- <arquivos>`, `git add` de novo e `pnpm format:check` com 0.
    - Clone limpo (diretório temporário do sistema, com `cp .env.example .env`) de **`bfa6bcb`**, o último commit de código, todos com 0: `pnpm install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (802 aprovados e 2 pulados), `build`, `db:check`, `test:integration` (181 aprovados e 3 pulados, os três de link simbólico, que rodam no CI Linux), o autoteste da higiene (`bash scripts/check-hygiene-test.sh`) e `history`. No projeto Compose `flowops-proof-2-3b`: `up -d --wait`, `db:migrate` duas vezes e `down -v`, todos com 0, sem contêiner nem volume restante.
    - Erros propositais, aplicados sem commit sobre `bfa6bcb` e desfeitos, rodando os 26 testes de `src/operations` (saída 1 em cada): rascunho lido antes da trava (reprova "salvamento de B trava primeiro", nos dois bancos); `FOR UPDATE` trocado por `SELECT` simples (os seis testes de concorrência); maior número lido antes da trava ("duas publicações", com `23505`); sem o filtro por organização ("isolamento por organização"); validação antes do arquivamento ("publicação em workflow arquivado"); sem o `READ COMMITTED` explícito ("salvamento de B trava primeiro" em `repeatable read`, com `40001`); `now()` no lugar de `clock_timestamp()` ("duas publicações": as duas versões ficaram antes da referência).
    - Não executados: `gh pr checks` e `pnpm audit`. Nada de push, PR ou merge.
- **Último commit verde** `bfa6bcb` é o último commit de código provado. O `worker_done` registra o hash do HEAD com a documentação e os resultados do clone limpo desse HEAD.
- **Pendências, riscos e limitações**
    - Inspeção independente e aprovação final do Rodrigo pendentes.
    - Para a 2.6a: registrar só o `safeErrorCode` de uma falha do banco (o erro do Drizzle traz o grafo nos parâmetros); validar o formato UUID dos IDs antes de chamar as operações (fora do formato, o PostgreSQL lança `22P02`); traduzir as recusas para 404, 409 e 422.
    - Toda gravação de versão deve passar por estas operações: o `max + 1` depende da trava.
- **Próxima ação recomendada** O tech lead reproduz as provas num clone descartável, encaminha o HEAD para a inspeção independente e apresenta o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.3b — Rodada 1 de correção (06/12/2026)

- **Origem e escopo** A inspeção do GPT-6.2 Sol high em `1d2c177` deu REVISE, com 1 achado médio e 3 baixos; as provas do tech lead em clone limpo saíram com 0. O Rodrigo aprovou a rodada. Um único commit, `fix: address 2.3b inspection findings`, sobre `1d2c177`. Escopo fechado nos quatro achados.
- **FLOW-23B-01 (médio)** O `inReadCommitted` pega a conexão do pool (`db.$client`), registra o `reportConnectionError` como listener de `error`, roda a transação de um Drizzle criado só sobre essa conexão, com `READ COMMITTED` explícito, e a devolve sempre num `finally`: `release(true)` (descarte) se houve exceção, `release()` numa recusa esperada. O listener sai depois do `release`, que recoloca o do pool de forma síncrona, sem intervalo sem listener e sem acúmulo. O erro lançado pela operação é preservado mesmo que o `ROLLBACK` falhe. O problema B (listener retirado pelo `pg-pool` 3.14.0 no `_acquireClient`) foi confirmado no teste: com o helper antigo, a queda gerou 2 erros não tratados no Vitest (o `57P01` FATAL e "Connection terminated unexpectedly"). No helper novo, a consulta em espera rejeita com `57P01`, e o fechamento do socket chega ao listener, que imprime só `database: erro de conexão (código: desconhecido)`.
- **Testes do FLOW-23B-01** (`workflow-lock.integration.test.ts`, pool próprio por caso): (a) o `BEGIN` rejeita (a primeira consulta da conexão é forçada a falhar), e a conexão é devolvida uma vez, com `release(true)`, e o mesmo pool atende a operação seguinte; (b) `pg_terminate_backend` derruba a conexão da publicação em espera comprovada: a operação rejeita com o código `57P01`, não há `uncaughtException`, todo aviso tem só o código, nenhuma versão é criada, e o mesmo pool atende a publicação seguinte. Com o helper antigo, os dois reprovaram (saída 1): em (a), a conexão ficou presa e o pool não encerrou no prazo; em (b), o erro veio sem código e houve 2 erros não tratados.
- **FLOW-23B-02 (baixo)** Nos testes de concorrência, cada conexão é protegida por um `finally` aninhado assim que é obtida; a trava de tabela é solta antes de aguardar as operações e devolver as demais conexões. Os auxiliares da espera comprovada (`backendPid`, `waiterOf`, `inBackground`, `rollbackAndRelease` e `lockTable`) foram para `integration-fixtures.ts`.
- **FLOW-23B-03 (baixo)** Caso novo do seed: organização e workflow já gravados, sem versão; a primeira execução para no `INSERT` da versão com a trava `SHARE`, e `pg_blocking_pids` prova que a segunda espera pela primeira. As duas terminam com sucesso, com uma única versão. Com a trava do seed (`lockWorkflow`) trocada por `SELECT` simples, o caso reprovou (saída 1, "no backend waited ... in time").
- **FLOW-23B-04 (baixo)** O caso arquivado continua. Caso novo: o ID fixo do workflow pertence a outra organização, e a organização do seed não existe. O seed lança `ProjectError`; depois, a organização do seed não existe, e o workflow alheio está intacto, sem versão.
- **Conferência adicional** Sem o `READ COMMITTED` explícito no helper novo, o teste em `repeatable read` ainda reprova (saída 1).
- **Desvios** O teste (a) força a falha do `BEGIN` substituindo a primeira consulta da conexão emprestada (`vi.spyOn`), porque não há como fazer o servidor recusar um `BEGIN` válido. O teste (b) confere o aviso pelo `console.error`, porque o Vitest não mostra a saída de testes aprovados. A regra "toda exceção descarta a conexão" vale também para violações de restrição; a limitação está na nota técnica. O `README` do pacote ganhou uma linha sobre a conexão.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high`.
- **Verificação** Locais, antes do commit, todos com 0: `typecheck`, `lint`, `test` (802 aprovados e 2 pulados) e `test:integration` (185 aprovados e 3 pulados; os 30 de `src/operations` passam). O hash do commit e a prova do novo HEAD em clone limpo ficam no `worker_done`.
- **Estado** em andamento, aguardando a reinspeção e a aprovação do Rodrigo.

### 2.3b — Rodada 2 de correção (06/12/2026, a última)

- **Origem e escopo** A reinspeção do GPT-6.2 Sol high em `1f3b283` deu FLOW-23B-03 e 04 como resolvidos e deixou três pontos; as provas do tech lead em clone limpo saíram com 0 (802 e 185 testes). O Rodrigo aprovou a rodada e autorizou editar também `packages/database/src/client.ts`, `client.test.ts` e `database.integration.test.ts`, só para o primeiro ponto (usei o `client.ts` e o `database.integration.test.ts`). Um único commit, `fix: keep an error listener on every pooled connection`, sobre `1f3b283`. Escopo fechado nesses três pontos.
- **FLOW-23B-01-CHECKOUT (alto)** O `createDatabase` registra `pool.on("connect", ...)`, que coloca em cada conexão nova um listener de `error` silencioso, com um comentário explicando por quê: na conexão ociosa o pool já avisa (um aviso aqui sairia em dobro); na conexão em uso, a consulta rejeita. O `pg-pool` 3.14.0 emite `connect` de forma síncrona no `_acquireClient`, antes de retirar o listener de ociosidade (conferido no código). O `inReadCommitted` não registra nem remove mais listener. O `migrate.ts` não mudou. Testes em `database.integration.test.ts`: uma conexão nova que emite `error` de forma síncrona no callback do `pool.connect`, antes de qualquer consulta, não lança (sem o listener, reprovou com saída 1: o `emit` lançou); e a queda de uma conexão ociosa gera exatamente um aviso, `database: erro de conexão (código: 57P01)`.
- **FLOW-23B-01-COMMIT (médio)** O helper envia `BEGIN ISOLATION LEVEL READ COMMITTED`, `COMMIT` e `ROLLBACK` na conexão obtida e entrega à operação um Drizzle sobre ela; o tipo `Transaction` passou a ser o desse Drizzle, sem `any` nem cast. Depois de uma falha da operação ou do `COMMIT`, o `ROLLBACK` é tentado (solta as travas) e a falha dele é ignorada; chega sempre o primeiro erro. Um `COMMIT` cuja resposta não é `COMMIT` lança `ProjectError`. Testes em `workflow-lock.integration.test.ts`: `COMMIT` e `ROLLBACK` falham com erros distintos, e chega o do `COMMIT` (com a falha do `ROLLBACK` propagada, reprovou com saída 1, chegando o erro do `ROLLBACK`); uma operação que engole um erro de SQL e retorna normalmente rejeita com `ProjectError`, e a linha que ela inseriu não existe (sem conferir o `command`, reprovou com saída 1: a promessa resolveu).
- **FLOW-23B-02-ROLLBACK (baixo)** O `rollbackAndRelease` descarta a conexão (`release(true)`) se o `ROLLBACK` falhar. No teste "a publicação de A trava primeiro", o bloqueador tem um só caminho de limpeza e é devolvido antes de aguardar as operações; a conexão do salvamento é protegida pelo `finally` de fora e devolvida depois delas. O auxiliar `unlock` foi removido.
- **Testes da rodada 1** O teste do `BEGIN` rejeitado continua igual e passa. No teste de `pg_terminate_backend`, a expectativa do aviso mudou: em vez de "pelo menos um aviso", agora é "no máximo um aviso, só com o código", porque o fechamento do socket cai no listener silencioso se a conexão ainda está emprestada, ou no do pool se chega depois do descarte. O resto do teste (rejeição com `57P01`, nenhuma `uncaughtException`, nenhuma versão e o pool atendendo a operação seguinte) não mudou. Com `BEGIN` sem o nível explícito, o teste em `repeatable read` ainda reprova (saída 1).
- **Desvios** O teste do `COMMIT` simula as falhas substituindo `client.query` da conexão emprestada só para `commit` e `rollback`, sem enviá-los ao banco. O teste de entrega usa o `pool.connect` com callback, que entrega a conexão de forma síncrona logo depois da retirada do listener. O `client.test.ts` não foi alterado.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high`.
- **Verificação** Locais, antes do commit, todos com 0: `typecheck`, `lint`, `test` (802 aprovados e 2 pulados) e `test:integration` (188 aprovados e 3 pulados). O hash do commit e a prova do novo HEAD em clone limpo ficam no `worker_done`.
- **Estado** em andamento, aguardando a reinspeção final e a aprovação do Rodrigo.

### 2.3b — Inspeção e integração (06/12/2026)

- **Revisão da ordem:** Codex em 2 rodadas, com APPROVED na segunda. O Rodrigo aprovou a ordem, que entrou em `0e60e62`.
- **Inspeção:** GPT-6.2 Sol high, sempre em sessão nova:
    - `1d2c177`: REVISE, com 1 achado médio e 3 baixos, tratados em `1f3b283`;
    - `1f3b283`: REVISE, com 1 alto, 1 médio e 1 baixo sobre quedas de conexão, corrigidos em `9e3f008`. O Rodrigo autorizou incluir `client.ts` e os testes dele;
    - `9e3f008`: APPROVED, com a observação baixa FLOW-23B-OBS-IDLE-END, que foi para o backlog.
- **Provas do tech lead** no clone limpo de `9e3f008`, todas com 0: os 7 passos do CI (`test`: 802 aprovados e 2 pulados), `db:check`, `test:integration` (188 aprovados e 3 pulados), o autoteste da higiene, `history` e `db:migrate` duas vezes num projeto Compose isolado, sem restos.
- **Publicação**, autorizada pelo Rodrigo: PR [#14](https://github.com/RodrigoGedam/flowops/pull/14), com `verify` e `integration` passando em `9e3f008`.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `9e3f008`, `history` e `index` com 0, e push. O PR #14 ficou merged, e a branch remota e o worktree foram removidos.
- **Worker:** Claude Sonnet 5.5 high, pedido e observado.
- **Último commit verde:** `9e3f008`.
- **Estado:** concluído e validado.

## 2.4a — Disparo transacional

- **Data** 06/12/2026.
- **Fase / ID** Etapa 2 / 2.4a.
- **Branch e commits** `etapa/2.4a-disparo-transacional`, criada sobre a `main` em `29040fc`. Os commits são `c1f9507` (`prepareInput` e testes), `d7b4144` (tabela `jobs`, migration `0003` e testes de schema) e `4a2175e` (`triggerWorkflow` e testes), seguidos por este commit de documentação.
- **Objetivo e aceite** Criar a tabela `jobs` e a operação que dispara um workflow, gravando a execução, as etapas e o primeiro job na mesma transação. A [ordem aprovada](work-orders/2.4a.md) define os doze aceites.
- **Alterações realizadas**
    - `packages/workflow-engine/src/input/prepare.ts` e `prepare.test.ts` (9 testes), exportado pelo `index.ts`.
    - `packages/database/src/schema/tables.ts`: tabela `jobs`; em `execution_steps`, a única `execution_steps_org_execution_node_key` no lugar do índice `execution_steps_execution_idx`. Migration `0003_add_jobs_table.sql`, snapshot e journal.
    - Testes de schema: casos de `jobs` em `schema-constraints` (aceitos e recusados, J08, job ativo, organização e cascata), casos de adulteração em `schema-catalog` (predicado do índice parcial, `ON DELETE` da FK e índice antigo recolocado), migração de um banco na `0002` com etapas em `migrate`, e a lista de sete tabelas em `database` e `migrate`.
    - `packages/database/src/operations/`: `trigger.ts`, `results.ts`, `index.ts`, `workflow-lock.ts` (força da trava como parâmetro) e os chamadores (`archive.ts`, `publish.ts`, `seed.ts`), `integration-fixtures.ts` e dois arquivos de teste (`trigger`, 16 testes; `trigger-concurrency`, 4).
    - README do pacote, nota técnica e índice.
- **Arquivos relevantes** `packages/workflow-engine/src/input/`, `packages/workflow-engine/src/index.ts`, `packages/database/` (`src/schema/tables.ts`, `migrations/`, `src/*.integration.test.ts`, `src/operations/`, `README.md`), `docs/technical/2.4a-disparo-transacional.md`, `docs/technical/README.md` e este handoff.
- **Decisões e ADRs** Sem ADR novo e sem dependência nova. Aplicam-se os ADRs 0002, 0005, 0006 e 0008. As decisões estão na [nota técnica](technical/2.4a-disparo-transacional.md).
- **Desvios da ordem**
    - A `0003` precisou ser reordenada: o `drizzle-kit` emitiu a única de `execution_steps` depois da FK `jobs_step_fk`, que a referencia. Movi só esse comando, com um comentário SQL; snapshot e journal são os gerados.
    - O índice da FK dos jobs (`jobs_step_idx`) é comum, não único: a única `jobs_execution_node_key` já impede o segundo job do nó, e duas únicas dariam duas constraints para a mesma violação. O índice parcial chama-se `jobs_active_execution_idx`.
    - As etapas também gravam `created_at` com `clock_timestamp()`, como a execução, para não ficarem com data anterior a ela. A ordem só pedia a execução e o job.
    - Exportações além das pedidas: `TriggerWorkflowInput`, `PrepareInputResult` e os tipos de cada recusa do disparo (`WorkflowNotPublished`, `FaultInjectionDisabled`, `InputTooLarge`, `InputInvalid`, `Triggered`, `TriggerWorkflowResult`).
    - Testes além dos pedidos: `prepareInput` mede a forma compacta e conta o escape de U+0000 como 6 bytes; o disparo grava número e array vazio como JSON; o disparo recusa P10 e P11 juntas; o índice parcial também recusa um segundo job com o primeiro `running`.
    - O sexto erro proposital foi provado de duas formas (pelo `db`, fora da transação, e numa transação separada depois do commit), porque só a segunda é pega pelo teste de tudo ou nada.
    - O teste de migração da `0003` sobre a `0002` ficou em `migrate.integration.test.ts`, que já tem os bancos vazios por cenário.
- **Documento técnico** [2.4a — Disparo transacional](technical/2.4a-disparo-transacional.md), listado em `docs/technical/README.md`.
- **Worker e revisor** Claude Sonnet 5.5 high pedido (ordem); observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão. Inspetor previsto: GPT-6.2 Sol high, em sessão nova; ainda não executado.
- **Comandos de validação e resultados reais**
    - Antes de cada commit, `index`, `identity` e `message` saíram com 0; depois de cada commit, `history` saiu com 0. As mensagens foram escritas sem BOM. A formatação usou `bash scripts/format-check.sh --write -- <arquivos>`, `git add` de novo e `pnpm format:check` com 0.
    - Clone limpo (diretório temporário do sistema, com `cp .env.example .env`) de **`4a2175e`**, o último commit de código, todos com 0: `pnpm install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (811 aprovados e 2 pulados), `build`, `db:check`, `test:integration` (231 aprovados e 3 pulados, os três de link simbólico, que rodam no CI Linux), o autoteste da higiene e `history`. No projeto Compose `flowops-proof-2-4a`: `up -d --wait`, `db:migrate` duas vezes (4 migrations registradas) e `down -v`, todos com 0, sem contêiner nem volume restante.
    - Erros propositais, aplicados sem commit sobre `4a2175e` e desfeitos com edição, rodando os 20 testes de `src/operations/trigger*` (saída 1 em cada): versão lida antes da trava ("(c)"); `FOR SHARE` como `SELECT` simples ("(a)" e "(c)"); `FOR SHARE` como `FOR UPDATE` ("dois disparos"); sem o filtro por organização ("ID inexistente e de outra organização"); input antes da flag ("flag desligada e U+0000"); job pelo `db`, fora da transação (13 testes); job numa transação separada ("tudo ou nada" e "(b)"); input sem conversão explícita ("JSON null"); `now()` no lugar de `clock_timestamp()` ("(c)").
    - Não executados: `gh pr checks` e `pnpm audit`. Nada de push, PR ou merge.
- **Último commit verde** `4a2175e` é o último commit de código provado. O `worker_done` registra o hash do HEAD com a documentação e os resultados do clone limpo desse HEAD.
- **Pendências, riscos e limitações**
    - Inspeção independente e aprovação final do Rodrigo pendentes.
    - Para a 2.5: concluir o job atual antes de inserir o sucessor, na mesma transação, ou o índice parcial recusa. Ramos paralelos exigiriam remover esse índice.
    - Para a 2.6a: traduzir as recusas para 404, 409, 413 e 422; registrar só o `safeErrorCode` (o erro do Drizzle traz o input nos parâmetros); validar o formato UUID dos IDs.
- **Próxima ação recomendada** O tech lead reproduz as provas num clone descartável, encaminha o HEAD para a inspeção independente e apresenta o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.4a — Inspeção e pausa de 06/12/2026

- **Provas do tech lead** Clone limpo de `05b3fe0`, todas com saída 0: install, `index`, `format:check`, `lint`, `typecheck`, `test` (811 aprovados e 2 pulados), `build`, `db:check`, `test:integration` (231 aprovados e 3 pulados), autoteste da higiene e `history`. No projeto Compose `flowops-proof-tl-2-4a`: `up -d --wait`, `db:migrate` duas vezes e `down -v`, sem restos. Nenhuma mensagem de commit tem BOM.
- **Inspeção** GPT-6.2 Sol high em `05b3fe0`, revisão estática: APPROVED, com 4 achados baixos:
    - FLOW-24A-01, `trigger.integration.test.ts:153`: em todos os grafos testados o gatilho é o primeiro nó. Falta disparar o G1 com os nós em outra ordem e conferir que o único job é o de `t`.
    - FLOW-24A-02, `trigger.integration.test.ts:191`: as versões são criadas em ordem de número e de data. Falta um caso com `created_at` em ordem inversa, em que a execução fixa a versão de maior `number`.
    - FLOW-24A-03, nota técnica (linha 122) e comentário em `trigger.ts:79`: o planejador só confere a topologia, não o `schemaVersion`. O texto deve dizer isso e que o disparo depende da validação feita na publicação.
    - FLOW-24A-04, `packages/database/README.md:109`: o seed faz dois `INSERT` antes da trava do workflow. A frase "todas começam pela trava" só vale para publicação, arquivamento e disparo.
- **Decisão do Rodrigo** Em 06/12/2026, aprovou corrigir os quatro achados numa rodada curta, antes do PR.
- **Próxima ação** Na próxima sessão, despachar a correção: um commit do worker, provas em clone limpo e reinspeção só da correção. O push, o PR e a integração ainda não foram autorizados.
- **Estado** em andamento.

### 2.4a — Rodada 1 de correção

- **Data** 07/12/2026.
- **Branch e commit** `etapa/2.4a-disparo-transacional`, sobre `48050fd`, num commit só (`fix: address 2.4a inspection findings`).
- **Alterações realizadas**
    - FLOW-24A-01: em `trigger.integration.test.ts`, o G1 com os nós em outra ordem (`set_priority`, `is_priority`, `t`) cria 3 etapas e só o job de `t`.
    - FLOW-24A-02: no mesmo arquivo, duas versões inseridas por SQL, já com as datas e sem `UPDATE`: a de número 2 entra primeiro e com `created_at` anterior ao da 1. A execução fixa a de número 2. Como a 2 entra primeiro, nem o UUIDv7 do `id` segue a ordem do número.
    - FLOW-24A-03: o comentário em `trigger.ts` e a nota técnica (decisão "O grafo não é validado de novo" e limitação) dizem que o `createExecutionPlan` só confere a topologia, não o `schemaVersion` nem a configuração, e que o disparo depende da validação feita na publicação. O comportamento não mudou.
    - FLOW-24A-04: no README do pacote, "começam pela trava" vale só para publicação, arquivamento e disparo; o seed é descrito em sequência (dois `INSERT ... ON CONFLICT DO NOTHING`, trava `FOR UPDATE`, leitura da versão e publicação).
    - Nota técnica: `trigger` passou de 16 para 18 testes, os dois erros propositais da rodada e a nova contagem da integração.
- **Erros propositais** Aplicados sem commit sobre `48050fd`, com os testes novos, rodando os 22 testes de `src/operations/trigger*`, e desfeitos com edição (`sed`, conferido com `sha1sum` do `trigger.ts`):
    - job do primeiro nó (`[...plan.nodes.keys()][0]`) no lugar de `plan.root`: saída 1, reprovou só "creates the job of t when the trigger is not the first node";
    - `orderBy(desc(workflowVersions.createdAt))` no lugar do `number`: saída 1, reprovou só "uses the highest number when created_at is in the reverse order".
- **Comandos e resultados reais, na árvore de trabalho antes do commit** `trigger.integration` sozinho com 18 aprovados; `format:check`, `lint` e `typecheck` com 0; `test` com 811 aprovados e 2 pulados (0); `test:integration` com 233 aprovados e 3 pulados (0). A higiene do commit e as provas do aceite 1 no clone limpo do HEAD vão no `worker_done`.
- **Desvios** Nenhum arquivo fora dos permitidos. O teste do FLOW-24A-02 também inverte a ordem do `id`, além do `created_at`, para que nenhuma das duas ordens substitua a do número.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão.
- **Próxima ação** O tech lead confere as provas, encaminha a correção à reinspeção e apresenta o resultado ao Rodrigo. Push, PR e integração continuam sem autorização.
- **Estado** em andamento.

### 2.4a — Reinspeção e integração (07/12/2026)

- **Revisão da ordem:** Codex em 2 rodadas, com APPROVED na segunda. O Rodrigo aprovou a ordem, que entrou em `29040fc`.
- **Inspeção:** GPT-6.2 Sol high, sempre em sessão nova:
    - `05b3fe0`: APPROVED, com 4 achados baixos, tratados em `7cf6952`;
    - `7cf6952`: APPROVED, com duas imprecisões de texto (o que restou do FLOW-24A-03 e o FLOW-24A-05), que foram para o backlog.
- **Provas do tech lead** no clone limpo de `7cf6952`, todas com 0: os 7 passos do CI (`test`: 811 aprovados e 2 pulados), `db:check`, `test:integration` (233 aprovados e 3 pulados), o autoteste da higiene, `history` e `db:migrate` duas vezes num projeto Compose isolado, sem restos.
- **Publicação**, autorizada pelo Rodrigo: PR [#15](https://github.com/RodrigoGedam/flowops/pull/15), com `verify` e `integration` passando em `7cf6952`.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `7cf6952`, `history` e `index` com 0, e push. O PR #15 ficou merged, e a branch remota e o worktree foram removidos.
- **Worker:** Claude Sonnet 5.5 high, pedido e observado, na construção e na correção.
- **Último commit verde:** `7cf6952`.
- **Estado:** concluído e validado.

## 2.4b — Captura, lease e fencing

- **Data** 07/12/2026.
- **Fase / ID** Etapa 2 / 2.4b.
- **Branch e commits** `etapa/2.4b-captura-lease-e-fencing`, criada sobre a `main` em `0aa587b`. Os commits são `99d29a3` (índice, migration `0004` e testes de schema), `9ec8402` (`withLease`, `renewLease` e testes), `1286e34` (`failStepTerminally` e testes), `11e569b` (`captureJob`, exportações e testes) e `85bf8f6` (testes com prazo aguardam a captura pendente), seguidos por este commit de documentação.
- **Objetivo e aceite** Criar, em `packages/database/src/queue/`, as operações com que um worker pega um job, mantém o lease e grava sob fencing, mais a falha terminal completa. A [ordem aprovada](work-orders/2.4b.md) define os catorze aceites.
- **Alterações realizadas**
    - `packages/database/src/schema/tables.ts`: índice `jobs_capture_idx`, btree em `(run_at, id)`, parcial para `queued` e `running`. Migration `0004_add_job_capture_index.sql`, snapshot e journal, gerados pelo `drizzle-kit` sem edição.
    - `packages/database/src/queue/`: `capture-query.ts`, `sql.ts`, `lease.ts`, `terminal-failure.ts`, `capture.ts`, `results.ts`, `index.ts` e cinco arquivos de teste de integração (`capture-index`, 1 teste; `lease`, 11; `terminal-failure`, 6; `capture`, 11; `capture-atomicity`, 1). `package.json` com o subcaminho `./queue`.
    - `schema-catalog.integration.test.ts`: quatro adulterações do índice novo. `integration-fixtures.ts`: apoio aos testes da fila.
    - Ajustes de texto da 2.4a: FLOW-24A-03 no comentário de `trigger.ts` e na nota técnica da 2.4a; FLOW-24A-05 no comentário do `lockWorkflow`. Nenhum comportamento mudou.
    - README do pacote (seção "Fila de jobs"), nota técnica e índice.
- **Arquivos relevantes** `packages/database/` (`package.json`, `src/schema/tables.ts`, `migrations/`, `src/queue/`, `src/schema-catalog.integration.test.ts`, `src/operations/integration-fixtures.ts`, `src/operations/trigger.ts`, `src/operations/workflow-lock.ts`, `README.md`), `docs/technical/2.4a-disparo-transacional.md`, `docs/technical/2.4b-captura-lease-e-fencing.md`, `docs/technical/README.md` e este handoff.
- **Decisões e ADRs** Sem ADR novo e sem dependência nova. Aplicam-se os ADRs 0002, 0005 e 0008. As decisões estão na [nota técnica](technical/2.4b-captura-lease-e-fencing.md).
- **Desvios da ordem**
    - Seis commits em vez de cinco: `85bf8f6` corrige dois testes com prazo, que não aguardavam a captura pendente depois de soltar a trava. Com o erro proposital 4, a captura atrasada terminava dentro do teste seguinte e derrubava três testes vizinhos. Só testes mudaram.
    - O texto da consulta da captura ficou num arquivo próprio (`capture-query.ts`), criado no passo 1, para o teste do `EXPLAIN` usar exatamente o texto da operação.
    - As operações da fila usam SQL escrito à mão, pela conexão da transação, e não o construtor do Drizzle (veja a nota técnica).
    - O teste "lease vence enquanto `run` executa" também deixa o relógio do banco passar, por cerca de 1 s, além do cenário (c). Só assim o job fica vencido na versão confirmada enquanto a linha está travada, e a captura concorrente prova o `SKIP LOCKED`.
    - Os testes do lease e da falha terminal montam o lease por SQL (`leaseBySql`), porque o `captureJob` só existe no passo 4. A recaptura real pelo `captureJob` aparece num teste a mais, na captura (X09).
    - Testes além dos pedidos: duas adulterações do índice (colunas em outra ordem e índice ausente); falha terminal com `abandoned` dentro do `withLease`; descendente fora de `queued` → exceção e nada gravado; fencing depois de uma recaptura real (X09).
    - O erro 9 foi aplicado como na 2.4a: a execução atualizada numa transação separada, depois do commit. É essa forma que o teste de tudo ou nada pega.
- **Documento técnico** [2.4b — Captura, lease e fencing](technical/2.4b-captura-lease-e-fencing.md), listado em `docs/technical/README.md`.
- **Worker e revisor** Claude Sonnet 5.5 high pedido (ordem); observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão. Inspetor previsto: GPT-6.2 Astra high, em sessão nova; ainda não executado.
- **Comandos de validação e resultados reais**
    - Antes de cada commit, `index`, `identity` e `message` saíram com 0; depois de cada commit, `history` saiu com 0. As mensagens foram escritas sem BOM. A formatação usou `bash scripts/format-check.sh --write -- <arquivos>`, `git add` de novo e `pnpm format:check` com 0.
    - Clone limpo (diretório temporário do sistema, com `cp .env.example .env`) de **`85bf8f6`**, o último commit de código, todos com 0: `pnpm install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (811 aprovados e 2 pulados), `build`, `db:check`, `test:integration` (267 aprovados e 3 pulados, os três de link simbólico, que rodam no CI Linux), o autoteste da higiene e `history`. No projeto Compose `flowops-proof-2-4b`: `up -d --wait`, `db:migrate` duas vezes (5 migrations registradas) e `down -v`, todos com 0, sem contêiner nem volume restante.
    - Erros propositais, aplicados sem commit sobre `11e569b` e desfeitos com edição, rodando os 30 testes de `src/queue` (saída 1 em cada): relógio no comando da trava ("(c)", pelos dois caminhos); sem o token ("(a)" e X09); sem o prazo ("(b)" e "(c)"); sem `SKIP LOCKED` (os dois testes de disputa e o do lease vencido durante `run`; repetido sobre `85bf8f6`, só esses três); sem o filtro de `run_at` ("fila vazia e `run_at` futuro"); sem abandonar a tentativa anterior (J13 e J14); sem o caso J14 (J14 e tudo ou nada); sem os descendentes (J14, falha terminal `failed`, G3 e descendente fora de `queued`); execução fora da transação (tudo ou nada, J14 e quatro testes da falha terminal). A tabela está na nota técnica.
    - Não executados: `gh pr checks` e `pnpm audit`. Nada de push, PR ou merge.
- **Último commit verde** `85bf8f6` é o último commit de código provado. O `worker_done` registra o hash do HEAD com a documentação e os resultados do clone limpo desse HEAD.
- **Pendências, riscos e limitações**
    - Inspeção independente e aprovação final do Rodrigo pendentes.
    - Limitação aceita (Q5): um grafo inválido ou um estado inconsistente gravado direto no banco faz a captura daquele job lançar exceção toda vez e bloqueia a fila atrás dele. Não há quarentena.
    - Para a 2.5b: gravar a conclusão e a retentativa dentro do `withLease`; usar o `failStepTerminally` na falha sem retentativa e na 4ª tentativa; concluir o job atual antes de inserir o sucessor, na mesma transação (índice parcial da 2.4a).
    - Para a 2.5c: o loop do worker guarda `jobId` e `leaseToken` da captura e trata `lease_lost` do heartbeat abandonando o resultado (ENG-J05 e J17).
- **Próxima ação recomendada** O tech lead reproduz as provas num clone descartável, encaminha o HEAD para a inspeção independente e apresenta o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.4b — Rodada 1 de correção

- **Data** 07/12/2026.
- **Inspeção** GPT-6.2 Astra high em `b76e07a`: REVISE, com os achados FLOW-24B-01 a FLOW-24B-08 e, nas limitações, a falta de um teste com uma versão mais nova que a fixada pela execução. As provas do tech lead em `b76e07a` passaram todas (`test` com 811 e `test:integration` com 267 aprovados). O Rodrigo aprovou a rodada 1 de 2.
- **Branch e commits** `etapa/2.4b-captura-lease-e-fencing`, sobre `b76e07a`: `7c77b82` (FLOW-24B-01, 05 e 06), `301eb5b` (FLOW-24B-02), `3e762b4` (FLOW-24B-04), `7973e45` (teste da versão fixada), `d866d5e` (FLOW-24B-07 e 08), seguidos por este commit de documentação.
- **Disposição dos achados**
    - FLOW-24B-01, corrigido: o `withLease` copia `jobId` e `leaseToken` na entrada, antes do primeiro `await`. Teste: o objeto muda durante uma espera comprovada com `pg_blocking_pids`; a gravação vale para o job original, e o outro job fica intacto.
    - FLOW-24B-02, corrigido: a tentativa nova grava `created_at` com o mesmo `ts` de `started_at`. Teste no SQL, na primeira captura e na recaptura.
    - FLOW-24B-03, só documentado: limitação aceita na nota técnica (relógio do servidor recuado entre a consulta da captura e a leitura do `ts`).
    - FLOW-24B-04, corrigido: a execução só vira `failed` se não restar etapa `queued` nem `running` da mesma organização e execução; senão, a conferência de linhas lança exceção e desfaz tudo. Teste em G3 com `normal` deixado em `queued`; o teste com o ramo irmão já `skipped` continua.
    - FLOW-24B-05, corrigido: token comparado como texto (`lease_token::text = $2`). Token malformado → `lease_lost`; `jobId` malformado continua exceção (`22P02`). A frase da nota técnica foi ajustada.
    - FLOW-24B-06, corrigido: um objeto `lease_lost` novo em cada recusa.
    - FLOW-24B-07, corrigido: o teste do lease que vence durante `run` dá 3 s ao prazo e reprova com mensagem própria se o lease vencer antes de `run`; continua provando o vencimento visto pelo banco e a captura concorrente `empty` antes de a trava ser solta.
    - FLOW-24B-08, corrigido: `capture-index` usa `rollbackAndRelease`; `leaseBySql` e `advanceExecution` liberam a conexão uma vez, descartam-na se o `ROLLBACK` falhar e preservam a exceção original.
    - Teste novo das limitações: uma versão 2 com outro descendente de `t`, publicada depois do disparo; a falha terminal usa a versão 1, a fixada pela execução.
- **Erros propositais** Aplicados sem commit sobre `d866d5e`, rodando os 37 testes de `src/queue`, e desfeitos com edição (conferidos com `sha1sum` e `git status` limpo), todos com saída 1: sem a cópia do `lease` (reprovou só o teste do objeto alterado durante a espera); `created_at` com o padrão da coluna (primeira captura e recaptura); execução `failed` sem conferir as etapas ativas (só o G3 com o ramo irmão em `queued`); token convertido para `uuid` (token malformado, pelos dois caminhos); versão mais recente no lugar da fixada (só o teste da versão fixada).
- **Comandos e resultados reais** Antes de cada commit, `index`, `identity` e `message` com 0; depois, `history` com 0; mensagens sem BOM. Clone limpo de **`d866d5e`**, o último commit de código, todos com 0: install, `index`, `format:check`, `lint`, `typecheck`, `test` (811 aprovados e 2 pulados), `build`, `db:check`, `test:integration` (274 aprovados e 3 pulados), autoteste da higiene, `history`, e no projeto Compose `flowops-proof-2-4b` `up -d --wait`, `db:migrate` duas vezes (5 migrations) e `down -v`, sem contêiner nem volume restante. As provas do clone limpo do HEAD final vão no `worker_done`.
- **Desvios** Cinco commits de código e um de documentação, em vez de um commit por achado: os achados do mesmo arquivo foram agrupados (01, 05 e 06 no `lease.ts`; 07 e 08 só em testes). Nenhum arquivo fora dos da ordem.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão.
- **Último commit verde** `d866d5e`, o último commit de código provado.
- **Próxima ação** O tech lead reproduz as provas num clone descartável, encaminha a correção à reinspeção e apresenta o resultado ao Rodrigo. Push, PR e integração continuam sem autorização.
- **Estado** em andamento.

### 2.4b — Reinspeção e integração (07/12/2026)

- **Revisão da ordem:** Codex, APPROVED na primeira rodada. O Rodrigo aprovou a ordem, que entrou em `0aa587b`.
- **Reinspeção** do GPT-6.2 Astra high em `74da4f5`, em sessão nova:
    - a primeira chamada falhou sem veredito, porque a cota do Codex acabou; a mesma inspeção rodou depois do reset;
    - resultado: **REVISE**, com um achado médio, o restante do FLOW-24B-05. As outras correções foram aceitas;
    - o tech lead o considerou baixo. Num PostgreSQL 18.7 descartável, um token com U+0000 gerou `22021`, sem o token na mensagem. O token vem sempre da captura, e nada é gravado;
    - o Rodrigo aceitou encerrar as correções na rodada 1 e levar o caso ao backlog, para a 2.5b.
- **Provas do tech lead** no clone limpo de `74da4f5`, todas com 0: os 7 passos do CI (`test`: 811 aprovados e 2 pulados), `db:check`, `test:integration` (274 aprovados e 3 pulados), o autoteste da higiene, `history` e `db:migrate` duas vezes num projeto Compose isolado, sem restos.
- **Publicação**, autorizada pelo Rodrigo: PR [#16](https://github.com/RodrigoGedam/flowops/pull/16), com `verify` e `integration` passando em `74da4f5`.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `74da4f5`, `history` e `index` com 0, e push. O PR #16 ficou merged, e a branch remota e o worktree foram removidos.
- **Worker:** Claude Sonnet 5.5 high, pedido e observado, na construção e na correção.
- **Último commit verde:** `74da4f5`.
- **Estado:** concluído e validado.

## 2.5a — Executor em `worker_thread`

- **Data** 07/12/2026.
- **Fase / ID** Etapa 2 / 2.5a.
- **Branch e commits** `etapa/2.5a-executor-em-worker-thread`, criada sobre a `main` em `bba9bab`. Os commits são `047ef9f` (dependência do motor, protocolo, thread real e testes dela) e `6104a40` (`startStep`, prazo, erros, `cancel()`, threads de teste e testes), seguidos por este commit de documentação.
- **Objetivo e aceite** Criar, em `apps/worker/src/executor/`, o executor que roda uma etapa numa `worker_thread`, com prazo de 10 s e encerramento da thread, sem banco e sem ligá-lo ao processo. A [ordem aprovada](work-orders/2.5a.md) define os catorze aceites.
- **Alterações realizadas**
    - `apps/worker/package.json`, `pnpm-lock.yaml` e `tsconfig.json`: dependência `@flowops/workflow-engine` (`workspace:*`) e referência ao projeto do motor.
    - `apps/worker/src/executor/`: `protocol.ts`, `step-thread.ts`, `executor.ts`, três arquivos de teste (`step-thread`, 2 testes; `executor`, 36; `executor.dist`, 2) e a pasta `testing/`, com nove threads de teste e dois arquivos de apoio.
    - README do worker (seção "Executor de etapas"), nota técnica e índice.
- **Arquivos relevantes** `apps/worker/` (`package.json`, `tsconfig.json`, `README.md`, `src/executor/`), `pnpm-lock.yaml`, `docs/technical/2.5a-executor-em-worker-thread.md`, `docs/technical/README.md` e este handoff.
- **Decisões e ADRs** Sem ADR novo e sem dependência externa. Aplicam-se os ADRs 0002 e 0008. As decisões estão na [nota técnica](technical/2.5a-executor-em-worker-thread.md).
- **Desvios da ordem**
    - Arquivos de apoio em `testing/` além das threads: `support.ts` (caminhos do `dist/`, mensagem clara sem ele e espera com prazo) e `thread-data.ts` (leitura das instruções das threads de teste). Nenhum código de produção os importa.
    - As threads de teste leem as instruções do campo `input` do `ExecuteStepContext`, que é o único dado que o `startStep` envia.
    - O `afterEach` de `executor.test.ts` chama `cancel()` e aguarda o `ended` de todas as threads criadas no teste, no lugar de um `finally` em cada teste. Os testes de `executor.dist.test.ts` usam `finally`.
    - Testes além dos pedidos: `-0` atravessando a thread, `succeeded` com `output: undefined` e mensagem que não é objeto.
    - Erro proposital 5 aplicado no `exit` (a saída sem resposta deixou de decidir). O teste do arquivo inexistente continuou passando, porque essa falha chega pelo evento `error` (`MODULE_NOT_FOUND`).
- **Documento técnico** [2.5a — Executor em `worker_thread`](technical/2.5a-executor-em-worker-thread.md), listado em `docs/technical/README.md`.
- **Worker e revisor** Claude Sonnet 5.5 high pedido (ordem); observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão. Inspetor previsto: GPT-6.2 Sol high, em sessão nova; ainda não executado.
- **Comandos de validação e resultados reais**
    - Antes de cada commit, `index`, `identity` e `message` saíram com 0; depois de cada commit, `history` saiu com 0. As mensagens foram escritas sem BOM. A formatação usou `bash scripts/format-check.sh --write -- <arquivos>`, `git add` de novo e `pnpm format:check` com 0.
    - Clone limpo (diretório temporário do sistema, com `cp .env.example .env`) de **`6104a40`**, o último commit de código, todos com 0: `pnpm install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (851 aprovados e 2 pulados, 35 arquivos), `build`, `db:check`, `test:integration` (274 aprovados e 3 pulados, os três de link simbólico, que rodam no CI Linux), o autoteste da higiene e `history`. Sem contêiner nem volume restante; o clone foi removido.
    - Erros propositais, aplicados sem commit sobre `6104a40`, com `pnpm build` antes de cada rodada, rodando os 40 testes de `apps/worker/src/executor`, e desfeitos com edição (conferidos com `sha1sum` e `git status` limpo). Todos saíram com código 1: (1) sem conferir o tempo na resposta → resposta aos 10.000 ms; (2) `>` no lugar de `>=` → resposta, erro e saída muda aos 10.000 ms; (3) sem rearmar → temporizador aos 9.999 ms e o teste de 10 s reais; (4) sem `terminate()` no prazo → temporizador aos 10.000 ms e o teste de 10 s reais, pelo prazo da espera do `ended`; (5) saída sem resposta ignorada → saída 0 sem resposta e saída muda aos 10.000 ms, pelo prazo da espera; (6) resposta fora do formato aceita → as sete respostas fora do formato; (7) sem `env: {}` → ambiente vazio; (8) sem o limite de memória → falta de memória; (9) `result` esperando `ended` → `result` sem esperar `ended`. Depois de desfeitos, `pnpm build` e os 40 testes passaram.
    - Tempo do `startStep` até o `result` de um `manual_trigger`, do `dist/`: mediana de 73,1 e 75,5 ms em duas rodadas de 30 (Intel Core i3-10110U, 12 GB, Windows 11, Node 24.21.0). Detalhes na nota técnica.
    - Não executados: `gh pr checks` e `pnpm audit`. Nada de push, PR ou merge.
- **Último commit verde** `6104a40` é o último commit de código provado. O `worker_done` registra o hash do HEAD com a documentação e os resultados do clone limpo desse HEAD.
- **Pendências, riscos e limitações**
    - Inspeção independente e aprovação final do Rodrigo pendentes.
    - Limitação aceita: uma única alocação enorme na thread ainda pode derrubar o processo, mesmo com o limite de 128 MB (nota técnica).
    - Para a 2.5b e a 2.5c: gravar o `result` dentro do `withLease`; nunca gravar `canceled`; esperar o `ended` no encerramento do processo; ler a flag e decidir `faultInjectionEnabled` antes do `startStep`.
- **Próxima ação recomendada** O tech lead reproduz as provas num clone descartável, encaminha o HEAD para a inspeção independente e apresenta o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.5a — Rodada 1 de correção

- **Data** 07/12/2026.
- **Inspeção** GPT-6.2 Sol high em `95220a0`: REVISE, com os achados FLOW-25A-01 a FLOW-25A-06. As provas do tech lead em `95220a0` passaram todas (`test` com 851 e `test:integration` com 274 aprovados, mais três repetições dos testes do executor). O Rodrigo aprovou a rodada 1 de 2.
- **Branch e commits** `etapa/2.5a-executor-em-worker-thread`, sobre `95220a0`: `d9dfd65` (FLOW-25A-01), `2f41ebc` (FLOW-25A-02), `8a20c92` (FLOW-25A-03), `d636ce9` (FLOW-25A-05 e 06), seguidos por dois commits de documentação: `f4601ca` e o que registra a interrupção.
- **Disposição dos achados**
    - FLOW-25A-01, corrigido: a thread é criada com `stdout: true` e `stderr: true`, e o executor drena os dois streams sem encaminhá-los. Teste: um processo filho (`testing/print-runner.ts`) roda o `startStep` do `dist/` com uma thread que escreve marcadores fictícios nos dois streams e depois falha; o resultado é `step_internal_error`, e nenhum marcador aparece na saída do processo.
    - FLOW-25A-02, corrigido: `executor.events.test.ts` faz o mock de `node:worker_threads` e emite os eventos na ordem escolhida, do lado do pai. `message`, `error` e `exit` → vale a resposta, com ouvinte de `error`; `error` antes da `message` → `step_internal_error`. A thread `reply-then-throw-thread.ts` e o teste que dependia da ordem de entrega foram removidos. Produção sem gancho novo.
    - FLOW-25A-03, corrigido: `cancel()` só chama o `settle()`. Teste, com a `Worker` falsa: um desfecho seguido de três `cancel()`, e dois `cancel()` sozinhos, pedem `terminate()` uma única vez.
    - FLOW-25A-04, recusado sem mudar código, com o motivo na nota técnica: só os testes injetam o relógio, e o relógio real não lança exceção.
    - FLOW-25A-05, corrigido: o teste de 10 s reais mede também do início ao primeiro tique e do último tique ao resultado; o teste de `cancel()` durante o laço espera, com prazo, o aviso que a thread dá por um `SharedArrayBuffer` imediatamente antes do laço.
    - FLOW-25A-06, corrigido: a limpeza do `step-thread.test.ts` dá 5 s ao `terminate()`; com os 10 s da espera da saída, o total fica abaixo do timeout de 20 s.
- **Erros propositais** Aplicados sem commit sobre `d636ce9`, com `pnpm build` antes de cada rodada, rodando os 44 testes de `apps/worker/src/executor`, e desfeitos com edição (conferidos com `sha1sum` e `git status` limpo; depois, `pnpm build` e os 44 testes passaram), todos com saída 1: sem `stdout: true` e `stderr: true` (só o teste da saída do processo, com os marcadores na saída); ouvinte de `error` removido depois do primeiro desfecho (só `message`, `error` e `exit`); `stopThread()` de volta no `cancel()` (os dois testes de `cancel()` com a `Worker` falsa, com 3 e 4 pedidos de `terminate()`).
- **Comandos e resultados reais** Antes de cada commit, `typecheck` e `test` completos, `index`, `identity` e `message` com 0; depois, `history` com 0; mensagens sem BOM; formatação com `format-check.sh --write`, `git add` de novo e `format:check` com 0. Os 44 testes de `apps/worker/src/executor` passaram mais três vezes seguidas em `d636ce9`. Clone limpo de **`d636ce9`**, o último commit de código, todos com 0: install, `index`, `format:check`, `lint`, `typecheck`, `test` (855 aprovados e 2 pulados, 36 arquivos), `build`, `db:check`, `test:integration` (274 aprovados e 3 pulados), autoteste da higiene e `history`, sem contêiner nem volume restante; o clone foi removido. As provas do clone limpo do HEAD final vão no `worker_done`.
- **Interrupção por memória** O commit de documentação rodou em segundo plano, num script que encadeia `typecheck`, `test` completo, `index`, `identity`, `message`, o commit e `history`. O Claude Code avisou que tinha interrompido o comando por falta de memória enquanto a sessão estava ociosa. A saída só mostrava `[killed]`, e o HEAD ainda estava em `d636ce9`. O worker não repetiu o comando e perguntou ao tech lead. O Rodrigo fechou programas e autorizou seguir, uma verificação por vez, em primeiro plano. Depois apareceu o `f4601ca`, gravado às 20:30:58: só o processo externo tinha sido encerrado, e o script continuou. Ele só faz o commit quando os testes e as três checagens da higiene saem com 0. A mensagem é idêntica ao arquivo conferido, e o `history` saiu com 0. Enquanto isso, o worker repetiu em primeiro plano `format:check`, `typecheck`, `test` (855 aprovados e 2 pulados) e `index`, `identity` e `message`, todos com 0, ainda sem limite de workers. Este registro entrou num commit de documentação a mais, sem emendar o anterior. Por orientação do tech lead, as provas do clone limpo do HEAD final rodam `pnpm test` e `pnpm test:integration` com `VITEST_MAX_WORKERS=2` no ambiente, sem mudar a configuração do Vitest.
- **Desvios** Quatro commits de código e dois de documentação (o segundo registra a interrupção por memória). FLOW-25A-05 e 06 ficaram juntos, porque só mudam testes. Os testes da `Worker` falsa ficam num arquivo próprio, `executor.events.test.ts`, e o do FLOW-25A-01 fica no `executor.dist.test.ts`, com o apoio `testing/print-thread.ts` e `testing/print-runner.ts`. Nenhum arquivo fora dos da ordem.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão.
- **Último commit verde** `d636ce9`, o último commit de código provado.
- **Próxima ação** O tech lead reproduz as provas num clone descartável, encaminha a correção à reinspeção e apresenta o resultado ao Rodrigo. Push, PR e integração continuam sem autorização.
- **Estado** em andamento.

### 2.5a — Reinspeção e preparo do PR (07/12/2026)

- **Reinspeção** do GPT-6.2 Sol high em `4366126`, em sessão nova e só de leitura: **APPROVED**, com três achados baixos (FLOW-25A-07 a 09). O Rodrigo aprovou levá-los ao backlog, sem a rodada 2.
- **Provas do tech lead** no clone limpo de `4366126`, todas com 0: install, `index`, `format:check`, `lint`, `typecheck`, `test` (855 aprovados e 2 pulados), `build`, `db:check`, `test:integration` (274 aprovados e 3 pulados), o autoteste da higiene, `history` e mais três execuções dos testes do executor. Os testes rodaram com `VITEST_MAX_WORKERS=2`, por pouca memória na máquina.
- **Último commit verde:** `4366126`. Este registro só muda documentação.
- **Próxima ação:** na próxima sessão, push da branch e abertura do PR, que o Rodrigo aprovou em 07/12/2026 para essa sessão. Depois, conferir o CI, que roda os testes do executor no Linux pela primeira vez, e pedir a autorização para integrar, em separado.
- **Estado:** em andamento (falta publicar e integrar).

### 2.5a — Integração (08/12/2026)

- **Publicação**, autorizada pelo Rodrigo: PR [#17](https://github.com/RodrigoGedam/flowops/pull/17), com `verify` e `integration` passando em `e232d95`. No CI Linux, o `test` teve 857 aprovados e nenhum pulado, com os 44 do executor.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `e232d95`, `history` e `index` com 0, e push. O PR #17 ficou merged, e a branch e o worktree foram removidos.
- **Último commit verde:** `e232d95`.
- **Estado:** concluído e validado.

## 2.5b — Persistência de resultados

- **Data** 08/12/2026.
- **Fase / ID** Etapa 2 / 2.5b.
- **Branch e commits** `etapa/2.5b-persistencia-de-resultados`, criada sobre a `main` em `cf205b5`. Os commits são `6298558` (token fora do formato e testes), `5a8cbde` (colunas, CHECKs, migration `0005`, `failStepTerminally` e testes) e `c15700d` (`recordStepResult`, exportações e testes), seguidos por este commit de documentação.
- **Objetivo e aceite** Criar, em `packages/database/src/queue/`, a operação que grava, sob o fencing da 2.4b, todo resultado de uma etapa: sucesso, erro com retentativa e falha definitiva, sem ligar o executor ao banco. A [ordem aprovada](work-orders/2.5b.md) define os dezenove aceites.
- **Alterações realizadas**
    - `withLease`: um `leaseToken` fora do formato UUID em minúsculas vira `null` antes da consulta e dá `lease_lost` (resto do FLOW-24B-05); frase da nota 2.4b ajustada.
    - `execution_steps.error_field` e `error_path`, com dois CHECKs (`is not distinct from`), na migration `0005`, gerada pelo `drizzle-kit`. O `failStepTerminally` grava os dois no `transform_path_missing`, e só nele.
    - `recordStepResult(db, lease, result, options?)`: cópia síncrona do resultado; conclusão (tentativa, job, etapa, ramo não escolhido e sucessor ou fim da execução); retentativa no mesmo job, com `run_at = ts + espera`; falha definitiva pelo `failStepTerminally`. Leitura da versão e plano extraídos para `execution-plan.ts`, comum à falha terminal.
    - `@flowops/database/queue` exporta `recordStepResult`, `StepResult`, `RecordStepResultOptions` e `RecordStepResultResult`.
    - Testes: `record-result` (34), `record-result-atomicity` (3), lease (de 16 para 20), falha terminal (campo e caminho), 7 casos de CHECK e o ajuste do teste da `0003`. Fixtures `makeDue` e `stepErrorsOf`.
    - README do pacote, nota técnica e índice.
- **Arquivos relevantes** `packages/database/src/queue/` (`record-result.ts`, `execution-plan.ts`, `lease.ts`, `terminal-failure.ts`, `results.ts`, `index.ts` e testes), `packages/database/src/schema/tables.ts`, `packages/database/migrations/` (`0005`, snapshot e journal), `packages/database/src/schema-constraints.integration.test.ts`, `packages/database/src/migrate.integration.test.ts`, `packages/database/src/operations/integration-fixtures.ts`, `packages/database/README.md`, `docs/technical/2.4b-captura-lease-e-fencing.md`, `docs/technical/2.5b-persistencia-de-resultados.md`, `docs/technical/README.md` e este handoff.
- **Decisões e ADRs** Sem ADR novo e sem dependência. Aplicam-se os ADRs 0002, 0005 e 0008. As decisões estão na [nota técnica](technical/2.5b-persistencia-de-resultados.md).
- **Desvios da ordem**
    - A frase da nota 2.4b entrou no commit do passo 1, junto com a correção que ela descreve, e não no de documentação.
    - A cópia do resultado também confere o código contra a lista dos códigos de `StepResult` e exige `field` e `path` em texto no `transform_path_missing`; uma saída que o `JSON.stringify` não converte lança exceção com mensagem própria. Os três casos lançam antes do banco, como o `canceled`.
    - O tudo ou nada ficou num arquivo próprio (`record-result-atomicity.integration.test.ts`), com banco próprio e um trigger por teste, removido num `finally`.
    - O campo e o caminho são lidos por uma fixture nova (`stepErrorsOf`), para não mudar a forma do `stepsOf`, que os testes anteriores comparam.
    - O teste da `0003` em `migrate.integration.test.ts` passou a comparar só as colunas que existiam na `0002`: com `row(s.*)`, as colunas da `0005` mudavam o texto.
    - Testes além dos pedidos: saída ausente (além de `undefined`), condição sem a chave `result`, o JSON `null` como saída e o caso aceito com campo e caminho.
    - Erro proposital 2 aplicado como inserção numa transação separada, depois do commit; o 1 também moveu a conclusão do job para antes do fim da execução no caminho sem sucessor. O 10 rodou duas vezes (depois do passo 1 e depois do passo 3). Detalhes na nota técnica.
- **Documento técnico** [2.5b — Persistência de resultados](technical/2.5b-persistencia-de-resultados.md), listado em `docs/technical/README.md`.
- **Worker e revisor** Claude Sonnet 5.5 high pedido (ordem); observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão. Inspetor previsto: GPT-6.2 Sol high, em sessão nova; ainda não executado.
- **Comandos de validação e resultados reais**
    - Antes de cada commit, `index`, `identity` e `message` saíram com 0; depois de cada commit, `history` saiu com 0. As mensagens foram escritas sem BOM. A formatação usou `bash scripts/format-check.sh --write -- <arquivos>`, `git add` de novo e `pnpm format:check` com 0.
    - No worktree, antes dos commits: `lint`, `typecheck` e `build` com 0 em cada passo; `test` com 855 aprovados e 2 pulados; `db:check` com 0 no passo 2; `test:integration` completo no passo 2 (uma falha no teste da `0003`, corrigida antes do commit, e o arquivo de novo com 0); os 78 testes de `src/queue` com 0 no passo 3.
    - Clone limpo (diretório temporário do sistema, com `cp .env.example .env`) de **`c15700d`**, o último commit de código, todos com 0: `pnpm install --frozen-lockfile`, `index`, `format:check`, `lint`, `typecheck`, `test` (855 aprovados e 2 pulados, 36 arquivos), `build`, `db:check`, `test:integration` (322 aprovados e 3 pulados, 17 arquivos; os 3 de link simbólico, que rodam no CI Linux), o autoteste da higiene, `history` e `db:migrate` duas vezes num banco vazio do projeto Compose `flowops-proof-2-5b`, com `down -v` no fim. Sem contêiner nem volume restante; o clone foi removido.
    - Erros propositais, aplicados sem commit e desfeitos com edição (conferidos com `sha1sum` e `git status` limpo), todos com código 1: (1) sucessor antes de concluir o job → 17 testes, todos os que concluem uma etapa com sucessor; (2) sucessor fora da transação → tudo ou nada no `INSERT` do sucessor; (3) sem marcar o ramo não escolhido → G1 e G3 com `false` e tudo ou nada na conclusão da execução; (4) `run_at` com relógio novo → retentativas de 2, 4 e 8 s e espera de 1,6 s; (5) job novo na retentativa → as três da retentativa e tudo ou nada na volta da etapa; (6) erro sem retentativa repetido → os cinco códigos e a tentativa `abandoned` intacta; (7) `result` lido depois da trava → cópia na entrada; (8) sem gravar `error_field` → `transform_path_missing` no `recordStepResult` e três testes da falha terminal; (9) `=` no CHECK, com a `0005` ajustada → `error_field` sem código; (10) token malformado enviado ao banco → U+0000 pelo `renewLease`, pelo `withLease` e pelo `recordStepResult`. De 1 a 8 e o 10 na segunda rodada, sobre `c15700d`, com os 78 testes de `src/queue`; o 9 com `schema-constraints` e `schema-catalog`; o 10 na primeira rodada sobre `6298558`, com os 20 testes do lease.
    - Não executados: `gh pr checks` e `pnpm audit`. Nada de push, PR ou merge.
- **Último commit verde** `c15700d` é o último commit de código provado. O `worker_done` registra o hash do HEAD com a documentação e os resultados do clone limpo desse HEAD.
- **Pendências, riscos e limitações**
    - Inspeção independente e aprovação final do Rodrigo pendentes.
    - Limitação: a migration `0005` falharia num banco com uma etapa `transform_path_missing` sem campo; nenhum banco do projeto tem esse dado.
    - Para a 2.5c: gravar o resultado do executor pelo `recordStepResult` com o `lease` da captura; nunca passar `canceled`; tratar uma exceção da operação como defeito (o job fica para a recaptura), sem convertê-la em `step_internal_error`; depois de uma queda no `COMMIT`, repetir a chamada é seguro.
- **Próxima ação recomendada** O tech lead reproduz as provas num clone descartável, encaminha o HEAD para a inspeção independente e apresenta o resultado ao Rodrigo.
- **Estado** em andamento.

### 2.5b — Rodada 1 de correção

- **Data** 08/12/2026.
- **Inspeção** GPT-6.2 Sol high em `55c4a97`: REVISE, sem defeito na gravação dos resultados, com os achados FLOW-25B-01 (média) e FLOW-25B-02 a 04 (baixos). As provas do tech lead em `55c4a97` passaram todas (`test` com 855 e `test:integration` com 322 aprovados, mais `db:migrate` duas vezes num banco vazio). O Rodrigo aprovou a rodada 1 de 2.
- **Branch e commits** `etapa/2.5b-persistencia-de-resultados`, sobre `55c4a97`: `b567432` (FLOW-25B-01), `a5aa24c` (FLOW-25B-02), `4f6216d` (FLOW-25B-03) e `6edd93f` (FLOW-25B-04), seguidos por este commit de documentação.
- **Disposição dos achados**
    - FLOW-25B-01, corrigido: no teste das retentativas, a comparação exata do `run_at` continua; depois dela, a fixture nova `postpone` leva o job a 1 hora à frente, a captura responde `empty`, e só então o `makeDue` o vence. Nenhum outro teste novo da 2.5b tem o padrão: a captura `empty` depois da falha definitiva não tem job ativo, e os demais vencem o `run_at` sem capturar antes.
    - FLOW-25B-02, corrigido: `field?: never` e `path?: never` nas variantes do `TerminalOutcome` que não são `transform_path_missing`, inclusive `abandoned`, com o comentário atualizado. Prova de tipos em `terminal-failure.integration.test.ts`: três `@ts-expect-error` sobre variáveis com `as const` (campo e caminho com outro código, com `abandoned`, e `transform_path_missing` sem eles), conferidos pelo `typecheck`.
    - FLOW-25B-03, corrigido: o `transform_path_missing` do `recordStepResult` saiu da lista dos códigos rodados no gatilho e ganhou teste próprio no `summary` do G3, uma etapa `transform` da versão fixada, com `ref` ← `$steps.high.orderId`. A folha do teste do `failStepTerminally` passou a ser o mesmo `summary`, com `matched` ← `$steps.c.result`. Os dois comparam os valores gravados.
    - FLOW-25B-04, corrigido: as fixtures novas `LETTERS_TOKEN` (token fixo com letras de a a f) e `setLeaseToken` gravam o token no job por SQL. A versão em maiúsculas dá `lease_lost` sem gravar, e a em minúsculas é aceita, no `lease.integration.test.ts` (pelos dois caminhos) e no `record-result.integration.test.ts`.
- **Erros propositais** Aplicados sem commit e desfeitos com edição (conferidos com `sha1sum` e `git status` limpo), todos com saída 1: `failStepTerminally` gravando sempre `orderId` e `order.id` (sobre `6edd93f`, 2 dos 79 testes de `src/queue`: o `transform_path_missing` do `recordStepResult` e a folha da falha terminal); sem `field?: never` e `path?: never` (sobre `a5aa24c`, `typecheck` com `TS2578` nas provas de outro código e de `abandoned`); formato do token com a flag `i` e comparação com `lower($2)` (sobre `6edd93f`, 3 dos 79 testes: o token em maiúsculas pelo `renewLease`, pelo `withLease` e pelo `recordStepResult`).
- **Comandos e resultados reais** Antes de cada commit, `format:check`, `lint` e `typecheck` com 0, o arquivo de teste afetado com 0, e `index`, `identity` e `message` com 0; depois, `history` com 0; mensagens sem BOM; formatação com `format-check.sh --write`, `git add` de novo e `format:check` com 0. Clone limpo de **`6edd93f`**, o último commit de código, num diretório temporário do sistema com `cp .env.example .env`, com `VITEST_MAX_WORKERS=2`, todos com 0: install, `index`, `format:check`, `lint`, `typecheck`, `test` (855 aprovados e 2 pulados, 36 arquivos), `build`, `db:check`, `test:integration` (323 aprovados e 3 pulados, 17 arquivos), autoteste da higiene, `history` e `db:migrate` duas vezes num banco vazio do projeto Compose `flowops-proof-2-5b` (6 migrations registradas), com `down -v` no fim. Sem contêiner nem volume restante; o clone foi removido. As provas do clone limpo do HEAD final vão no `worker_done`.
- **Desvios** Um commit por achado. No FLOW-25B-03, o `transform_path_missing` saiu da lista do teste dos cinco códigos, que agora roda quatro no gatilho, e ganhou teste próprio; o teste da folha da falha terminal trocou o `set_priority` do G1 pelo `summary` do G3, para ter um par de campo e caminho da configuração diferente do usado no `recordStepResult`. A prova de tipos é um teste do arquivo de integração da falha terminal, conferido pelo `typecheck`. Nenhum arquivo fora dos da ordem.
- **Worker** Claude Sonnet 5.5 high pedido; observado `claude-sonnet-5-5` com `CLAUDE_EFFORT=high` no ambiente da sessão.
- **Último commit verde** `6edd93f`, o último commit de código provado.
- **Próxima ação** O tech lead reproduz as provas num clone descartável, encaminha a correção à reinspeção e apresenta o resultado ao Rodrigo. Push, PR e integração continuam sem autorização.
- **Estado** em andamento.

### 2.5b — Reinspeção e preparo do PR (08/12/2026)

- **Provas do tech lead** em `82322d4`, num clone limpo, todas com 0: install, `index`, `format:check`, `lint`, `typecheck`, `test` (855 aprovados e 2 pulados), `build`, `db:check`, `test:integration` (323 aprovados e 3 pulados), autoteste da higiene e `history`. Nenhuma mensagem de commit tem BOM. O `db:migrate` duas vezes num banco vazio foi feito em `55c4a97`; a rodada 1 não mudou as migrations.
- **Reinspeção** do GPT-6.2 Sol high em `82322d4`, em sessão nova e só de leitura: **APPROVED**, sem achados. Os quatro anteriores estão resolvidos.
- **Comentário corrigido pelo tech lead**, com aprovação do Rodrigo, neste commit: em `terminal-failure.ts`, a frase sobre o `never` dizia que o CHECK do banco recusaria a etapa. Sem o `never`, a função descartaria os campos indevidos e gravaria nulos. Só o comentário muda, depois da reinspeção.
- **Push e PR** autorizados pelo Rodrigo. A integração depende do CI e de outra autorização.
- **Estado** em andamento.

### 2.5b — Integração (08/12/2026)

- **Publicação**, autorizada pelo Rodrigo: PR [#18](https://github.com/RodrigoGedam/flowops/pull/18), com `verify` e `integration` passando em `4f02e93`. No CI Linux, nenhum teste foi pulado: `test` com 857 aprovados e `test:integration` com 326.
- **Integração**, aprovada pelo Rodrigo: fast-forward da `main` até `4f02e93`, `history` e `index` com 0, e push. O PR #18 ficou merged, e a branch e o worktree foram removidos.
- **Último commit verde:** `4f02e93`.
- **Estado:** concluído e validado.
