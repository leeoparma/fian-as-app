# CLAUDE.md — fian-as-app

Contexto permanente do projeto. Leia antes de qualquer mudança.

## O que é este projeto

App de controle financeiro pessoal usado por Leo e sua parceira Carol. Suporta perfis BR / AU / US (moedas e mercados diferentes). Leo é iniciante em programação e trabalha com Claude como parceiro de desenvolvimento — explique decisões técnicas em linguagem simples e em português.

## Arquitetura

- **Frontend:** React em arquivo único — `src/App.jsx` (~4.200+ linhas). Não modularizar sem discussão prévia com o Leo. Há um plano futuro de extrair funções puras de cálculo para módulos testáveis, mas isso deve ser feito de forma incremental e combinada.
- **Cálculos financeiros:** `calc.mjs` — funções puras com testes (`compraAcao`, `vendaAcao`, etc.). **Sempre rodar os testes antes de qualquer commit que toque em cálculo.**
- **Deploy:** Vercel (`fian-as-app.vercel.app`), automático via push no GitHub (`leeoparma/fian-as-app`).
- **Proxy/API:** Cloudflare Worker (`controlfinanceiro.leeo-parms.workers.dev`). Código versionado em `worker/worker.js` desde 25/07/2026. **CORRIGIDO em 22/09/2026:** a nota anterior dizia que o Worker "não tem deploy via git" e exigia colar no painel — **falso hoje**. `wrangler.toml` está configurado (`name="controlfinanceiro"`, `main="worker/worker.js"`, `account_id`, cron `0 21 * * *`, `keep_vars=true`) e o wrangler 4.114.0 está em devDependencies. O deploy é `./node_modules/.bin/wrangler deploy`. Exige `wrangler login` numa sessão interativa (o token expira; o Claude não consegue rodar o login, que abre navegador). `keep_vars=true` preserva os secrets no deploy. Editar `worker/worker.js` continua NÃO mudando produção sozinho — precisa do comando. Se uma mudança envolver o Worker, avisar o Leo explicitamente que ele precisa fazer esse deploy manual. Segredos (BRAPI_TOKEN, GEMINI_KEY, ANTHROPIC_KEY, CRON_SECRET, VAPID_PRIVATE_JWK) vêm de env/secrets do Cloudflare — nunca hardcodar no arquivo.
- **Backend/dados:** Supabase (`llpzdrqgvkpxjnecttkb.supabase.co`) — auth e dados. Acesso via `fetch` cru na API REST (objeto `supa` no topo do arquivo) — **não** usa o SDK `supabase-js`. Formato de erro do GoTrue neste projeto é `{code, error_code, msg}` (confirmado em 2 bugs reais: 403 de logout em 16/07 e login silenciosamente aceito com senha errada em 18/07) — **não** `{error, error_description}`. Qualquer checagem de erro de auth deve considerar `error_code`/`msg`, nunca só `.error`.
- **Cotações:** brapi (apenas módulos gratuitos — NÃO usar módulos pagos) com fallback para Yahoo Finance.
- **Cartões de crédito:** não são uma entidade própria — são `bancos` com `tipo==="cartão"` (`limite`, `diaFecha`, `diaVence`). As faturas são calculadas na hora em `CartaoTab`, agrupando despesas por `faturaDeCompra()` — não existem persistidas (o array `data.faturas` é um recurso aposentado do modelo antigo, não usar).

## Regras de segurança — NÃO QUEBRAR

1. **Splitwise:** a tabela `public.splitwise` tem RLS ativado e é acessada EXCLUSIVAMENTE via funções `SECURITY DEFINER` (`load_shared` / `save_shared`) chamadas por `/rest/v1/rpc/`. Nunca reintroduzir acesso direto à tabela no frontend.
2. **Notificações push:** são criptografadas ponta a ponta e têm restrições de conteúdo. Não enviar dados sensíveis em texto claro.
3. **Entrada em grupos Splitwise:** exige aprovação. Grupos novos recebem sufixo aleatório no código.
4. **Features de IA (qualquer chamador de `askClaude`):** números são SEMPRE calculados em JS, nunca pela IA (IA alucina somas). Só agregados vão no prompt — nunca transações brutas (privacidade + custo). Vale para as ~12 features que usam o proxy: análise do Relatório Mensal, perfil de empresa, leitura de nota fiscal por foto, oportunidades, alocação, risco etc. (Esta regra nasceu junto com a feature "como uso meu dinheiro", removida em 26/07/2026 — o princípio sobreviveu à feature.)
5. **Cache local (localStorage) SEMPRE escopado por `user_id`:** as chaves `all_profiles`, `all_profiles_ts`, `active_profile`, `sw_grupos`, `sw_ativo`, `sw_nome` e `sw_solicitado` NUNCA devem ser lidas/gravadas "cruas" — sempre via `kAllProfiles(userId)` / `kAllProfilesTs(userId)` / `kActiveProfile(userId)` / `kSwGrupos(userId)` / `kSwAtivo(userId)` / `kSwNome(userId)` / `kSwSolicitado(userId)` (helpers perto de `lsGet`/`lsSet` no topo do arquivo). Sem isso, trocar de conta no mesmo navegador reintroduz vazamento de dados entre contas — bug real, 16/07/2026: o perfil da conta A foi salvo por cima do perfil da conta B na nuvem, porque o app confiava em `localStorage.all_profiles` sem checar de qual usuário ele era. Mesma classe de bug achada no Splitwise em 19/07/2026 (identidade — quais grupos você participa, seu nome, convite pendente). A chave `` `sw_${cod}` `` (conteúdo COMPARTILHADO de um grupo específico) é diferente e não precisa de escopo por usuário — é dado colaborativo por natureza, não identidade pessoal.

## Convenções de cálculo

- **Preço médio de ações:** convenção de execução da corretora (broker execution convention), validada contra notas de corretagem reais do Leo.
- **Corretagem:** é uma despesa real e visível no app, não embutida silenciosamente no preço.
- **Fluxos de investimento:** ➕ Aportar e ➖ Vender são os fluxos oficiais de compra/venda.
- **Pagamento de fatura de cartão:** abatimento em cascata — quita a fatura fechada mais antiga não paga primeiro, excedente abate a aberta, sobra vira crédito para a próxima (`calcFaturaPagamentos` em `calc.mjs`). Implementado como duas transações emparelhadas (despesa no banco de origem + receita no banco-cartão, categoria `"Pagamento de fatura"`, incluída em `CAT_INTERNAS`), igual ao padrão já usado em Transferência entre bancos. Vale só para lançamentos feitos a partir de 14/07/2026 em diante — nada retroativo.

## Limitações conhecidas e ACEITAS (não "corrigir")

- ~~Indicadores BR (P/VP, ROE, margem, dívida) ficam vazios — exigiriam brapi pago.~~ **FALSO, corrigido em 26/07/2026.** A brapi grátis de fato não entrega esses campos, mas o **Fundamentus** entrega — e o Worker já o consultava. P/VP e ROE funcionavam o tempo todo (produção devolvia 0,63 e 7,7% para BBAS3); a margem líquida vinha vazia por um **bug de escaping**, não por limitação de API paga: `pega("Marg\. Líquida")` gerava uma regex procurando barra invertida literal. Hoje `fetchFundamentus` extrai **41 campos** (múltiplos, margens, balanço, resultados) — ver "Ampliação da extração do Fundamentus" abaixo.
- Divergência de metodologia no DY foi analisada e aceita.
- Google News frequentemente bloqueado a partir de Cloudflare Workers — fallbacks já existem.

## Pendências abertas (baixo risco, fazer quando solicitado)

- Token brapi: o hardcode foi resolvido (código atual do Worker lê de `env.BRAPI_TOKEN`, secret no Cloudflare — confirmado ao versionar `worker/worker.js` em 25/07/2026). **Falta confirmar se o token antigo exposto foi ROTACIONADO** (gerar um novo no brapi e trocar o secret) — mover pra env não invalida o token que já vazou em versões antigas. Fora do alcance do Claude: painel do brapi + painel da Cloudflare.
- **Bug latente no Worker (`/push-send`)**: achado ao versionar o código em 25/07/2026 — o endpoint usa `user.email` mas nunca define `user` (falta o `const user=await ur.json()` que o `/push-test` tem). Todo push de Splitwise via `/push-send` deve estar retornando 500 ("user is not defined") silenciosamente. Corrigir exige editar `worker/worker.js` E fazer o deploy manual no painel da Cloudflare.
- **🟡 Números de IA EXIBIDOS (não gravados) — bloco separado, não corrigido.** 8 chamadas devolvem números que vão para a tela sem passar por `profiles.data`: preço-alvo de notícias (App.jsx:3708), `preco`/`pl`/`pvp`/`dy`/`roe`/`cagr_lucro`/`score` das oportunidades (:3751, :3791), indicadores do raio-X por IA (:3824), `score_carteira` e `retorno_estimado_12m` (:3859), o comparador (:3890), alocação e risco (:3902, :3909). Não contaminam dado gravado, mas são apresentados com a mesma aparência de dado apurado. **Nota sobre o comparador:** o prompt diz *"indicadores fundamentais (NÃO preço)"* — alguém teve o cuidado pela metade, excluiu o preço e manteve P/L, P/VP, DY e ROE, que são igualmente verificáveis e igualmente inventáveis. Decidir: selo de "estimativa de IA" ou remoção.
- **G5 — cobertura de FII no painel de proventos (NÃO IMPLEMENTADO, sem caminho exercido).** Desenho aprovado em 21/08/2026, adiado por falta de dado: **não existe nenhum FII na carteira** — os tipos presentes nos três perfis são `Ações` e `Renda Fixa`. Quando houver FII, mostrar no painel que parte do provento é devolução de capital, reusando `coberturaFfoFii` (calc.mjs), que é pura e desacoplada. **Restrição de desenho já decidida: SOB DEMANDA, nunca automático ao abrir a aba.** Os dados de FFO vêm de `WORKER/fii-detalhe?papel=…`, uma requisição por fundo, e não são persistidos em `profiles.data` — N fundos = N requisições por boot, a mesma classe do incidente de egress de julho. Botão explícito por ativo, ou um que carregue todos com o custo declarado na tela. Referência de valor: MXRF11 tinha cobertura agregada de 85,5% em 08/2026. Ao implementar, lembrar que isto nasce sem nenhum caminho exercido e não terá como ser verificado com dado real até existir um FII.
- **📅 SETEMBRO/2026 — conferir a janela exata do Bloco E.** Quando `2026-08` (que tem `em`: BR e AU gravaram `em=2026-08-15`) virar o mês anterior, o cálculo de "No mês" passa a usar a data REAL da foto em vez do fallback. **Conferir se o número muda para o valor ESPERADO, não apenas se muda** — a diferença entre corrigir e mascarar é justamente essa. O esperado se calcula assim: pegar os aportes do perfil entre o dia 1 do mês da foto e o `em` dela; o "No mês" deve subir exatamente pela soma desses aportes (`quantidade × preço`), porque eles deixam de ser descontados de uma base que já os contém. Os snapshots de julho dos três perfis NÃO têm `em` e nunca vão ter — julho continuará no fallback para sempre.
- **⚠️ ABERTO E DISTORCENDO NÚMERO HOJE — dupla subtração de aportes em `ganhoAcoesEntreSnapshots`** (achado em 11/08/2026 ao montar o teste do ativo encerrado; NÃO corrigido, escopo de outra fase). A função desconta `aportesPeriodo` a partir de `${mesAnterior}-01`, mas o snapshot daquele mês é gravado **ao abrir o app**, ou seja, tipicamente no FIM do mês — então os aportes feitos durante o mês já estão dentro da base `ini.valorAtual` e são descontados de novo. Prova nos dados reais do Leo: o snapshot `2026-07` do BBAS3 já registra 385 unidades, e os dois aportes de julho (09/07 e 23/07, R$ 2.785,80 juntos) caem dentro da janela `2026-07-01 → hoje`. Afeta "No mês" e "No ano" da aba de rentabilidade de RV, sempre subestimando o ganho de quem aportou no período. Correção provável: a janela de aportes deve começar na data em que o snapshot foi tirado, não no dia 1 — o que exige gravar essa data no snapshot (`historico[]` hoje só guarda `mes`).

## Sincronização, importação de extrato e recorrência — 28/12/2026

- **`src/sync.mjs` é o ÚNICO caminho aparelho ⇄ nuvem.** Toda edição de `allData` passa por `editarTudo()`/`setData()` → `motor.registrar()` (grava no aparelho e marca pendente na hora) → `salvarNuvem()`. Nunca chamar `supa.save` direto nem `setAllData` para editar dado. Substitui o `salvarComRetry` citado em trechos antigos deste arquivo; as travas de base64 e de fonte continuam em `sanitizarParaNuvem`, chamado pelo motor.
- **Como decide:** junção de 3 pontas (base em `sync_base:<uid>`, local, nuvem), registro a registro. Apagado fica apagado; mesmo campo mudado nos dois lados → vence o aparelho que está salvando. Se nada mudou na nuvem, custa só o carimbo (~200 bytes).
- **Bugs reproduzidos em navegador com nuvem simulada, no build de `592429e`:** (1) lançar e fechar antes do save, tendo a nuvem como última gravação → lançamento apagado ao reabrir; (2) aparelho sem cache + nuvem levando ~5s → recorrência/foto mensal editavam o vazio e ele era gravado por cima: a conta simulada foi de 3 lançamentos para 0; (3) dois aparelhos → o último a salvar apagava o do outro.
- **Rotina automática que edita dado (foto mensal, migração) espera `carregado>0`.** Rodar antes da nuvem responder foi a origem do caso 2.
- **Limite conhecido:** entre ler o carimbo e gravar há uma janela de milissegundos em que dois aparelhos ainda podem colidir. Fechar exigiria gravação condicional no Supabase.
- **`src/extrato.mjs`:** OFX, CSV e PDF, 100% no aparelho, sem IA (regra 4). PDF novo que não ler direito: criar fixture FICTÍCIA em `tests/fixtures/extratos.json` com o mesmo layout, nunca commitar extrato real. **Sem lookbehind em regex** (derruba o app no iOS < 16.4). Testado com 6 layouts sintéticos; ainda não com extrato real.
- **Leitor de PDF é carregado por URL estável (`?url` + `import()`), NÃO como pedaço do bundle.** Como pedaço, o nome mudava a cada deploy e quem estava com a página aberta recebia "Importing a module script failed" (Safari, 28/12/2026). Mesmo cuidado para qualquer `import()` futuro. O app também avisa "Há uma versão nova" (compara o hash do index.html). Testado em WebKit 18.2 via `playwright@1.49`.
- **Duplicata:** `conciliar()` — "certa" (FITID, ou mesma data+tipo+valor na conta), "provavel" (±3 dias), "outra" (igual em outra conta, só aviso). As duas primeiras entram desmarcadas.
- **Transferência na importação:** `aplicarImportacao()` (pura) lança as duas pontas com o mesmo `transfId`; se a outra já existe (mesmo valor, sentido oposto, ±3 dias; ±7 entre países), liga em vez de repetir. Conta tipo cartão → `Pagamento de fatura`. Entre países, a taxa sai de DENTRO do total do extrato, e sem o valor do outro lado só esta ponta é lançada. `conciliar()` soma envio+taxa do grupo para reconhecer a linha única na reimportação.
- **Recorrência automática é uma CHAVE (`recAuto` = dia em que foi ligada; na aba Lançamentos, vale nos 3 perfis).** Desligada: nada entra sem confirmação. Ligada: entra sozinho só o que vence daquele dia em diante, com aviso e Desfazer; atrasado anterior sempre pede confirmação (`separarRecorrentes`). `pendentesRecorrencia()` lista o que venceu desde `rec.ultimoLanc`, nos 3 perfis; o card no topo lança os marcados, com id `rec_<rec>_<data>` (dois aparelhos não duplicam). O que for recusado não reaparece.
- **Datas:** "hoje" é `hojeLocal()`; `toISOString()` dava ontem em Sydney antes das 11h. Mês do seletor é índice relativo a janeiro do ano corrente (−1 = dezembro passado).

## Estado das features

- **Relatório Mensal:** v3 entregue e aprovada (10/07/2026) — fullscreen com saldo, barras mês a mês, curva de gasto acumulado, donut de categorias, fixo/variável, patrimônio, renda fixa e ações. Seção completa de ações chega no relatório de agosto. Upgrades futuros só por uso real, a pedido do Leo.
- **Feature REMOVIDA: "como uso meu dinheiro" (26/07/2026)** — a seção de análise de gastos com IA (lista de categorias + toggles Essencial/Pode cortar + botão "Analisar com IA") saiu a pedido do Leo. Ficava na aba **Relatórios** (`RelatoriosTab`), não no Dashboard — o CLAUDE.md antigo a descrevia como "próxima feature grande" mesmo ela já existindo há semanas. Saíram ~48 linhas: 3 `useState` (`aiResult`/`aiLoading`/`aiErro`), o bloco de lógica (`ESSENCIAIS_PADRAO`, `catFlags`, `flagDe`, `setFlag`, `catAnalise`, `analisarIA`) e o `<Card>` do JSX. O prop `setData` de `RelatoriosTab` ficou órfão (era consumido só pelo `setFlag`) e foi removido junto, na assinatura e no call site. **Nada saiu do Worker** — usava o proxy genérico `askClaude`, compartilhado com as outras features; nenhuma rota era exclusiva dela, logo nenhum deploy manual foi necessário. Não havia teste cobrindo (a lógica nunca foi extraída pra `calc.mjs`). Cuidado ao mexer perto: `relAi`/`relAiBusy` são a análise de IA do **Relatório Mensal**, feature diferente que continua viva.
  - **`data.catFlags` continua no perfil salvo, como peso morto ACEITO.** Remoção passiva não funciona neste modelo de save: `supa.save` serializa o objeto `data` inteiro e substitui a coluna JSONB, e esse objeto (carregado da nuvem) ainda carrega a chave — parar de escrever não apaga nada. Escrever migração ativa pra apagar um objeto de strings no perfil de todo mundo foi avaliado e recusado: risco desproporcional ao ganho. Não "corrigir" isso sem pedido explícito.
- **Pagamento de fatura de cartão:** entregue e validada pelo Leo com dados reais (14/07/2026) — card "💳 Pagar fatura" na aba Cartão, abatimento em cascata, mostra pago/falta por fatura e crédito disponível. Cobertura de testes em `calc.mjs`.
- **Fix: header da aba Renda Fixa divergia dos cards (15/07/2026)** — diagnosticado por engenharia reversa na UI pelo Leo (header "Total" ≠ soma dos cards, diferença de R$124,23). Causa: `calcValorLiquidoRF` (usada no header e no IR/líquido de cada card) só sabia calcular pela fórmula de taxa fixa (`calcValorAtualRF`), enquanto o valor bruto do card já usava a série real do BCB (`calcValorAtualRFHistorico`) — dois caminhos divergentes pro MESMO ativo. Fix: `calcValorLiquidoRF` ganhou parâmetro opcional `series`; os 3 pontos de consumo (header, IR/líquido por card, líquido de IR agregado) agora passam `seriesBCB`. Invisível em Prefixado (não depende de índice) — só aparecia em CDI/IPCA. Validado pelo Leo com dados reais: header bate exato com a soma dos cards.
- **Fix: `inv.valorAtual` congelado com fórmula de taxa fixa (16/07/2026)** — extensão do fix acima. Em vez de corrigir cada uma das ~13 telas que leem `inv.valorAtual` (Dashboard, BancoCard, relatórios, snapshot mensal...), corrigido na ORIGEM: `buscarDados` (refresh a cada 60s / "Atualizar todos") e `saveInv` (criar/editar ativo) agora gravam `valorAtual` com `calcValorAtualRFHistorico` em vez de `calcValorAtualRF`. Todas as telas que leem o campo passam a herdar o valor correto automaticamente, sem tocar nelas. `totalRF`/`totalInvest` na aba Investimentos continuam com cálculo ao vivo à parte (não a leitura do campo) — ficam ao lado do card "Rentabilidade" que também calcula ao vivo, então evitam até a janela de 60s de defasagem entre dois números na mesma tela.
- **Fix cosmético: Fatos Relevantes com `link:null` (16/07/2026)** — a aba Notícias de um ativo sempre envolvia cada "fato relevante" (`fatos`, vindo do Worker `/news`) num `<a href={f.link}>`, mesmo quando `f.link` era `null` — parecia clicável mas não ia a lugar nenhum. Agora só vira `<a>` quando existe `f.link`; sem link, renderiza como `<div>` (mesmo estilo, sem cursor de link).
- **Nota sobre `compoeFatorMensalProRata`** (16/07/2026): investigado o teste que estava falhando por ~R$0,91 — não é regressão nem bug de lógica (função não mudou desde que o teste foi escrito). O pro-rata mensal é uma aproximação documentada que nunca reproduz a interpolação diária proprietária de cada banco; a tolerância do teste (`0.5`) só estava mais apertada do que o resíduo real medido. Ajustada para `1`, com o motivo documentado no próprio teste.
- **Fix de segurança: vazamento de dados entre contas no mesmo navegador (16/07/2026)** — achado por acidente pelo Leo via DevTools: logout retornou 403 do Supabase (`session_not_found`) e a tela continuou mostrando o dashboard antigo. Causa raiz: `all_profiles`/`all_profiles_ts`/`active_profile` no localStorage nunca tiveram o `user_id` embutido — a lógica de "local vence a nuvem" (proteção contra perder dados com a nuvem fora do ar) comparava timestamps sem checar de quem era o cache, e podia empurrar o perfil da conta ANTERIOR pra dentro do registro Supabase da conta NOVA (escrita legítima, autenticada corretamente — não é falha de RLS, é o client confundindo de quem eram os dados). Fix: as 3 chaves passam a ser escopadas por `user_id` (ver regra de segurança 5, acima) em TODOS os pontos de leitura/escrita (inclusive o "vigia" de retry de save, que tinha o mesmo bug por um caminho separado). `handleLogout` agora limpa o cache da conta que está saindo e recarrega a página; `handleLogin` já troca `allData`/`profileId` pro cache do novo usuário na hora, sem esperar a sincronização assíncrona. **Ainda não confirmado 100% com as duas contas reais do Leo** — o teste dele em 17/07 não deu pra concluir nada (a chave escopada pode nem ter chegado a ser criada antes de clicar Sair); ver pendência do `sw_*` acima, achada no mesmo teste.
- **Otimização: polling de 25s baixava o payload inteiro a cada vez (17/07/2026)** — medido pelo Leo via DevTools Network: ~16KB por poll, projetando ~1,6GB/mês por aba aberta, batendo na cota de egress da organização (140% do limite, grace period até 12/08/2026). Causa: `puxar()` chamava `supa.load()` (que sempre busca `data,updated_at` juntos) só para comparar timestamp e descobrir que quase sempre nada mudou. Fix: novo método `supa.loadTs(t,id)` busca só `updated_at` (~200 bytes); `puxar()` só chama `supa.load()` (o payload completo) se a nuvem realmente estiver mais nova que o local. Mesma mensagem de log, mesmo intervalo de 25s — só o custo por chamada mudou. Não testado com Network tab real (Claude não acessa login) — validar: poll deve aparecer pequeno quando nada mudou, e completo (~16KB) só depois de uma edição real.
  - **Datas de egress — são DUAS coisas distintas, ambas válidas (confirmado pelo Leo em 08/08/2026):** o **grace period** da cota estourada termina em **12/08/2026** (prazo único, não haverá segundo); o **ciclo de faturamento** corrente é **06/08–06/09/2026** (recorrente, é o que zera o contador todo mês). Não confundir uma com a outra ao planejar prazo — o texto acima cita só o grace period.
- **Fix: login com senha errada era aceito silenciosamente (18/07/2026)** — causa raiz: `LoginScreen.handle()` checava `if(r.error)` pra decidir se o login falhou, mas o Supabase deste projeto usa `{code,error_code,msg}` (ver Arquitetura acima), então `r.error` nunca existia e o código sempre caía no caminho de sucesso — chamando `onLogin(undefined,undefined,undefined)`. Isso montava um `session` truthy (mesmo com token/user vazios), passava do gate de login, e renderizava o dashboard todo zerado — parecia que "qualquer senha" funcionava. Fix: checagem trocada para `if(r.error_code||r.error||!r.access_token)` no login (a prova definitiva de sucesso é ter um `access_token` de verdade) e `if(r.error_code||r.error)` no cadastro (mesma suposição de formato errado, achada em conjunto — não tinha sido reportada como quebrada, mas era o mesmo risco). Não testado com credenciais reais (Claude não digita senha nem errada — ver política de segurança) — validar: senha errada deve mostrar "Email ou senha incorretos" e continuar na tela de login; senha certa deve funcionar normal.
- **Feature: "Esqueceu a senha?" (18-19/07/2026)** — entregue e validada ponta a ponta pelo Leo (email chegou, link abriu `ResetPasswordScreen`, senha nova salva, login com ela funcionou). Fluxo: link na tela de login → `LoginScreen` mode `"reset-request"` (só email) → `supa.recover(email, window.location.origin)` (`POST /auth/v1/recover?redirect_to=...`, mensagem de sucesso SEMPRE genérica, não revela se o email existe) → o link do email volta com `#access_token=...&type=recovery` anexado → `AppInner` lê a hash no boot (ANTES do gate de sessão — recovery tem prioridade mesmo com sessão já aberta), limpa a hash da URL na hora (`history.replaceState`) e renderiza `ResetPasswordScreen` (nova senha + confirmar, mínimo 6 caracteres) → `supa.updatePassword(token, novaSenha)` (`PUT /auth/v1/user`) → volta pro login normal, força reautenticação com a senha nova. Erro 429 do `handleRecover` mostra mensagem específica de rate limit, distinta do erro de conexão genérico.
  - **SMTP:** usa **Gmail SMTP** (`smtp.gmail.com:587`, com Senha de App do Google — não a senha normal), configurado em Auth → SMTP Settings no painel do Supabase. **Não é Resend** — foi tentado primeiro mas o modo sandbox (sem domínio verificado) só manda email pro endereço dono da conta Resend, o que quebrava pra qualquer conta que não fosse essa (ex: Leo tem 2 contas, gmail e hotmail). Gmail SMTP não tem essa restrição — manda pra qualquer destinatário, grátis, sem precisar de domínio próprio.
  - **⚠️ NUNCA testar `/auth/v1/recover` (ou qualquer endpoint de auth que envia email) com endereço FICTÍCIO/inexistente** — o Supabase de fato tenta entregar, e um endereço que não existe sempre bate (bounce). Aconteceu em 18/07/2026: testes via curl com `teste-diagnostico-nao-real@example.com` geraram bounces reais e quase derrubaram o privilégio de envio de email do projeto inteiro. Testar só com endereço real, sem repetir em sequência (rate limit).
- **Investigação de vazamento de egress 29/06-11/07/2026 (sem logs disponíveis — investigação por código, não reprodução)**: Realtime nunca foi usado (confirmado em todo o histórico do git). Materialização de recorrências Splitwise só roda em ação do usuário (abrir grupo), sem timer. `puxar()` (poll de 25s corrigido em 17/07) só existe desde 14/07 — não é o culpado desse incidente específico, é anterior. Dois timers automáticos existiam no período (`invRefreshRef` 60s, `wlRefreshRef` 30s, ambos desde 10/06) mas disparam principalmente ESCRITA (POST), que normalmente não conta como "egress" no Supabase (egress é o que o servidor deles devolve em leituras). **Suspeito mais forte, endereçado em 19/07**: o loop de retry/backoff do `tentar()` (sync principal) e o "vigia" de retry de save (`iniciarVigiaDeSalvamento`) eram **infinitos** — sem teto de tentativas — e tinham `catch` mudo (sem log nenhum). Se o Supabase teve qualquer instabilidade real durante o período (não confirmável sem logs), esses loops teriam martelado `supa.load()` (~16KB) a cada 30s por aba aberta, indefinidamente, sem deixar rastro nenhum no console pra depois investigar. Fix: `tentar()` agora para depois de `MAX_TENTATIVAS=20` (backoff 3s→8s→20s→30s intocado até lá) e expõe `syncEsgotado` na UI ("Não foi possível sincronizar. Recarregue a página."); ambos os catches agora logam `console.error` com status/mensagem real do erro, antes descartada por completo. Não resolve retroativamente o incidente de 29/06-11/07 (já não tem como reproduzir), mas fecha o mecanismo mais plausível e garante visibilidade se acontecer de novo.
  - **⚠️ CORREÇÃO (08/08/2026): só UM dos dois loops foi capado.** O texto acima diz que os dois eram infinitos e depois descreve o fix — lendo rápido parece que os dois foram resolvidos. Não foram. `tentar()` tem `MAX_TENTATIVAS=20` de verdade (App.jsx ~5020/5085, verificado no código vivo). **`iniciarVigiaDeSalvamento()` continua sem teto nenhum** (App.jsx ~148-165): `tentativa` satura só o INTERVALO em 60s (`ESPERAS=[4000,10000,25000,45000,60000]`), a linha final reagenda sempre, e ele roda para sempre. O que foi aplicado nos dois foi o `console.error`, não o teto. Atenuante: o vigia chama `supa.save` (POST = ingress); só devolve corpo quando toma 401 e renova sessão (~1-2KB), então um vigia travado custa ~90KB/dia — é lacuna de robustez, não de egress. Agravante levantado pelo Leo: `importar()` grava payload arbitrário, então um import grande que falhe põe um POST de MBs num loop sem fim.
  - **⚠️ CAUSA RAIZ REAL DO INCIDENTE 29/06-11/07, achada em 08/08/2026 — o suspeito acima estava certo no mecanismo e errado por 130× no número.** Evidência nova: os 19 exports do app em `~/Downloads/financas_*.json` (não só os 3 recentes) dão a série completa do payload. 27/06: 22,9KB, zero fotos. **28/06 e 29/06: 2.909KB e 2.914KB, com UMA foto de NF de 2,82MB = 99,2% do payload.** 14/07 em diante: 57KB, zero fotos. A foto aparece um dia antes do vazamento começar e some na janela em que ele termina. Não há export entre 29/06 e 14/07, então a data exata da remoção fica nesse intervalo — mas nenhuma outra hipótese tem esse alinhamento. **Naquele período `supa.load()` não custava ~16KB: custava 2,13MB com gzip** (base64 de JPEG praticamente não comprime). Um loop de retry por 1 hora = 255MB, não ~2MB; 5GB estourariam em 20 horas de loop. E mesmo SEM loop nenhum, 6 boots/dia × 14 dias já dariam 179MB. A lição: ao investigar um incidente passado, NUNCA usar o tamanho de payload de hoje para raciocinar sobre um período em que ele era outro — medir o payload da época. Git confirma que nenhum commit removeu a foto (`-S nfImg` não tem nada entre 01/07 e 17/07): ela foi apagada pelo app, à mão.
  - **Correção de closure obsoleto (19/07/2026, achada em code review do Leo)**: a 1ª versão checava `!loadOk.current` em `retomar()`, mas não bloqueava contra o teto — depois de esgotar as 20 tentativas, qualquer evento de foco/online (`retomar`) disparava `tentar()` de novo, contradizendo "só reload ou nova sessão recomeça". A correção óbvia (checar o state `syncEsgotado` dentro de `retomar`) NÃO funcionaria: `tentar`/`retomar` são definidos uma única vez por efeito (dependência `[session?.token]`), então leriam pra sempre o valor de `syncEsgotado` de quando o efeito montou (closure obsoleto de state em React). Fix real: variável `esgotado` de closure comum (mesmo padrão de `cancelado`/`timer`/`tentativa` — nunca usar `useState` para algo lido dentro de closures de efeito que não redisparam com aquele state como dependência).
- **Fix de segurança: identidade do Splitwise vazava entre contas (19/07/2026)** — extensão do fix de `all_profiles` (16/07). `sw_grupos`/`sw_ativo`/`sw_nome`/`sw_solicitado` (quais grupos você participa, seu nome nos grupos, convite pendente) nunca tiveram `user_id` embutido, mesmo depois do fix de logout — foi identificado mas ficou pendente até agora. `SplitwiseTab` ganhou uma prop `userId` (antes só recebia `userEmail`) pra poder escopar as 4 chaves com os novos helpers `kSwGrupos`/`kSwAtivo`/`kSwNome`/`kSwSolicitado`. A chave `` `sw_${cod}` `` (conteúdo de um grupo específico, compartilhado entre membros) foi deixada como está de propósito — não é dado de identidade pessoal. Validado pelo Leo: código revisado confirma que `SplitwiseTab` só lê/escreve as chaves escopadas (sem fallback pra chave crua em lugar nenhum) e que `userId` chega sempre populado (componente só monta atrás do gate de sessão em `AppInner`) — nenhuma investigação adicional necessária.
  - **Limpeza de órfãs do Splitwise no logout (19/07/2026, achado em teste do Leo)**: o `handleLogout` já limpava as órfãs da família `all_profiles` (Passo 3 do fix de 16/07) mas **esqueceu** as órfãs sem escopo do Splitwise (`sw_grupos`, `sw_ativo`, `sw_nome`, `sw_solicitado`, sem `:uid`) — ficavam paradas no DevTools depois do logout, mesmo já não sendo lidas por código nenhum. Achado também `sw_codigo`, órfã ainda mais antiga (nome usado antes de virar `sw_ativo`, entre 09-20/06/2026, achado via `git log -S`). Todas agora limpas no `handleLogout` junto com as outras. Cosmético — nunca foi vazamento ativo, já que nada as lia.
  - **Decisão de produto (19/07/2026): `handleLogout` NÃO limpa mais `kSwGrupos(uid)`/`kSwAtivo(uid)`/`kSwNome(uid)`/`kSwSolicitado(uid)`.** Limpar essas 4 (chegou a ser feito no fix acima) criava atrito real: sair e entrar de novo com a MESMA conta perdia o vínculo com o grupo, exigindo reingressar pelo código toda vez. A proteção contra vazamento entre contas está no ESCOPO por `user_id` (a chave em si já é diferente por conta), não em apagar no logout — então parar de limpar não reabre nenhum risco. As chaves órfãs SEM escopo (`sw_grupos` etc. sem `:uid`, incluindo `sw_codigo`) continuam sendo limpas normalmente — são lixo de versões antigas, sem relação com essa decisão.

- **Fix: % de ganho errada no card de renda variável (23/07/2026, CXSE3)** — achado por conferência aritmética do Leo: card mostrava +34,8% quando os próprios números davam 24,6% (ganho R$620,20 ÷ custo R$2.518,60). Causa raiz em duas partes: (1) o card dividia o ganho pelo campo GRAVADO `valorInvestido` enquanto o ganho em R$ vinha de qtd×PM — numerador e denominador de fontes diferentes; (2) `saveInv` na EDIÇÃO de uma ação preservava o `valorInvestido` velho pra sempre (o form herda `{...inv}` e o `||` nunca chegava no PM×qtd novo; o campo nem aparece no modal de ações pra corrigir à mão). Engenharia reversa bateu exata: 620,20÷1.782,18=34,80%. Fix: nova função pura `posicaoRV(inv)` em `calc.mjs` (custo/atual/lucro/% SEMPRE de qtd×PM, com fallback pra `valorInvestido||valor` só quando não há PM — ativos legados tipo "Outros"), usada no card e no `totalInvestido` (a % geral da carteira no topo da aba, que tinha o mesmo defeito); `saveInv` agora recalcula `vi=PM×qtd` pra não-RF na edição (RF continua usando o campo digitado). Ocorrências de baixa gravidade (contextos de IA, texto do modal de resgate, invMes) NÃO foram tocadas — se curam sozinhas quando o dado for regravado numa próxima edição/aporte. Testes cobrem o caso real do CXSE3 + regressão dos outros 4 ativos.

- **Ampliação da extração do Fundamentus (26/07/2026)** — `fetchFundamentus` saiu de 7 para **41 campos**, sem mudar a estratégia de parsing (o `pega` ancora no texto do rótulo dentro de `<span class="txt">` e pula até a `<td class="data">` seguinte — robusto a reordenação de colunas; foi só adicionar chamadas). Dois achados que valem lembrar:
  - **Bug de escaping (corrigido):** `pega("Marg\. Líquida")` nunca casou. A literal JS já continha a barra invertida, e o escapador dentro do `pega` escapava de novo, gerando `Marg\\\.` — regex que procura barra literal. **Nunca passe rótulos pré-escapados para o `pega`**: ele faz o escaping sozinho.
  - **⚠️ Guarda do zero-filler — NÃO "corrigir" achando que é bug:** bancos e parte das seguradoras não têm estrutura de custo/receita tradicional, e o Fundamentus preenche os campos do esquema não-financeiro com **ZERO** em vez de omiti-los (BBAS3/BBDC4/ITUB4/SANB11 mostram `Marg. Líquida 0,0%`). Zero é pior que vazio: passa por número válido e contamina qualquer cálculo. A regra: quando `Marg. Bruta === "-"`, campos do esquema não-financeiro que leiam **exatamente zero** viram `null`. Discriminante validado em 14 papéis, zero falso positivo. Alternativas testadas e **descartadas**: `Subsetor==="Seguradoras"` anularia os 8,9% legítimos da PSSA3; `ROIC==="-"` não pega a CXSE3 (ROIC real, margens zeradas). A regra é deliberadamente estreita — só desconfia de zero **dentro** do layout financeiro, então a PSSA3 mantém `Dív. Bruta = 0` (seguradora sem dívida, dado correto).
  - Rótulo correto do endividamento é **`Dív Líq / Patrim`**; `Div.Br/Patrim` não existe na página.
  - `Receita Líquida`, `EBIT` e `Lucro Líquido` aparecem 2x (12 meses e 3 meses). O `pega` usa `.match()` e pega sempre a 1ª = 12 meses — daí o sufixo `_12m` nas chaves. Capturar o trimestre exigiria `matchAll` + índice.
  - O `/raiox` agora repassa **todos** os campos do Fundamentus por um loop "só preenche buraco", em vez da lista manual de 4 campos que existia. Campo novo em `fetchFundamentus` chega ao app sozinho.
  - `div_yield` (Fundamentus) é campo separado e **não** alimenta o `dy` — a divergência de metodologia no DY continua sendo limitação aceita.

- **Coleta para o checklist Buy and Hold (27/07/2026)** — três coletores novos alimentam 9 dos 10 critérios. O 10º foi investigado a fundo e **não tem dado**; ver abaixo antes de tentar de novo.
  - **`fetchProventos`** (`fundamentus.com.br/proventos.php?papel=X&tipo=2`): a página tem duas tabelas e usamos a agregada por ano, ancorada em `id="resultado-anual"` (não por posição). Ela agrupa por **data-ex** e **inclui JCP** — verificado: WEGE3 2025 dá 2,451 no total contra 2,054 se contasse só "DIVIDENDO". Isso importa porque no Brasil o JCP é metade do provento e **o Yahoo não o separa**. Entrega `cagr_provento_5a`, `pagou_todo_ano_5a` e `provento_por_ano`.
    - ⚠️ **A tabela só lista anos em que HOUVE pagamento** — ano sem provento fica *ausente*, não vem com zero. Por isso `pagou_todo_ano_5a` checa **presença** numa janela fixa de 5 anos fechados, não valor > 0 no que veio. Quem mexer nisso e trocar por `.every(v => v > 0)` reintroduz o bug.
    - O CAGR é calculado entre as pontas da janela e **pode ser positivo mesmo com ano pulado** (fixture de teste: pulou 2023 → CAGR 8,8% com `pagou_todo_ano_5a: false`). Na tela, o critério só deve passar se os **dois** campos concordarem.
  - **`fetchIdadeBolsa`** (chart `range=max`): ⚠️ **o Yahoo tem um PISO em 2000-02-01.** WEGE3 e BBAS3 devolvem essa data idêntica, que não é a estreia de nenhuma das duas; CXSE3 devolve 2021-04-26, batendo com o IPO real. Regra: data > piso = idade exata; data = piso = listada há **no mínimo** ~26 anos. O campo `anos_bolsa_minimo` sinaliza o caso — **nunca apresentar `anos_bolsa` como idade exata quando ele for `true`**. Para o critério "> 5 anos" os dois casos respondem com certeza. Custo ~41KB; o Yahoo força granularidade mensal em `range=max` (testado `1mo` e `3mo`: idênticos), então **não substitui** a chamada de 3y que alimenta `var_semana`/`var_mes`.
  - **`fetchLucroAnual`** (`quoteSummary/incomeStatementHistory`): ⚠️ **o quoteSummary FUNCIONA para papéis `.SA`** — a suposição de que "BR só tem brapi" era falsa. O `fetchIndicadores` roteia BR direto para a brapi e nunca o chamava; este é caminho novo, não reaproveitamento. Devolve **exatamente 4 anos**, então o critério é "sem prejuízo nos últimos 4 anos" e **nunca deve ser rotulado como "nunca deu prejuízo"**.
  - **❌ "Lucro nos últimos 20 trimestres" é INVIÁVEL — não tentar de novo.** Teto de 4 trimestres confirmado por três caminhos independentes (`incomeStatementHistoryQuarterly`=4, `earningsChart.quarterly`=4, `financialsChart.quarterly`=3). Alternativas fechadas: **`balancos.php` do Fundamentus exige CAPTCHA** (e resolver CAPTCHA está fora do que o Claude faz), `resultados_trimestrais.php` só entrega links para documentos do CVM/RAD (não estruturado), e os módulos de demonstrativo da brapi são pagos. Decisão de produto: o critério fica **fora** da tela — 4 trimestres não distingue empresa consistente de empresa em recuperação, e critério que parece dizer algo sem dizer é pior que critério ausente.
  - Custo somado: 3 chamadas extras por raio-X de ativo BR (~93KB). Só rodam em **ação do usuário** ao abrir um ativo — não há polling, ao contrário do `puxar()` de 25s que causou o estouro de egress em julho.

- **⚠️ A watchlist tinha DY e ROE gerados por IA, persistidos no Supabase (27/07/2026) — NÃO restaurar** — achado pelo Leo ao conferir o preço-teto da BBAS3 no raio-X. Três problemas encadeados no card da watchlist (`AnaliseTab`):
  - **Preço-teto com fórmula errada**: era `preco*(dy/dyAlvo)`, ou seja, o provento dos ÚLTIMOS 12 MESES ÷ DY alvo. Bazin usa a **média de 5 anos**. Dava veredito **oposto** ao do raio-X: BBAS3 aparecia "✗ acima do teto" (R$ 19,72) no card e "✓ abaixo" (R$ 51,10) no modal — clicar no ticker invertia a conclusão. Mesma classe do bug do header de Renda Fixa (15/07): dois caminhos calculando o mesmo valor.
  - **O `dy` que alimentava esse cálculo vinha da IA.** O `/quote` devolve `dy: null` e `roe: null` para papéis BR (a brapi grátis não entrega) e para ETFs AU. O `addWatch` tem um fallback `precisaIA=!obj.pl||!obj.dy||!obj.roe` que pede os números ao `askClaude`. O `pl` escapa porque a brapi o fornece de verdade — mas `dy` e `roe` eram **sempre** alucinados nesses mercados.
  - **E ficavam gravados.** A watchlist é persistida em `data.watchlist` (Supabase, sincroniza entre aparelhos — não é só localStorage). O `refreshAll` só sobrescreve quando `real.dy` não é nulo, o que para BR nunca acontece: o número alucinado **sobrevivia a todos os refreshes**.
  - **Fix aplicado**: o bloco de preço-teto e o badge de DY saíram do card. O preço-teto correto existe só no raio-X, via `precoTetoBazin`, que tem `provento_por_ano` de verdade — o card não tem esse dado, porque se alimenta de `/quote` e atualiza a cada 30s (chamar o Fundamentus por ticker nesse ritmo repetiria o estouro de egress de julho).
  - **Pendências conhecidas, não corrigidas ainda**: (1) o `addWatch` ainda PEDE `dy`/`roe` à IA e grava no Supabase, mesmo sem exibir — quem adicionar um badge de ROE no futuro exibirá dado alucinado sem saber; (2) o `precoCtx` da análise de carteira injeta `DY:${w.dy}` de volta num prompt de IA, ou seja, alucinação virando entrada de outra alucinação; (3) o botão "+ Watchlist" da lista de oportunidades grava `dy`/`pl` vindos direto da IA. Ver regra de segurança 4.

- **Triagem de FII (30/07/2026)** — `/fii-triagem` no Worker + funções puras em `calc.mjs`. ⚠️ **Não reaproveitar Graham, Bazin nem o checklist Buy and Hold para FII**: FFO substitui lucro, VP/Cota substitui VPA, a distribuição é obrigatória por lei e "ROE > 10%" não tem equivalente. Aplicar régua de ação a FII gera número plausível e errado.
  - **Fontes:** `fii_resultado.php` (560 fundos, 495 KB, 1 requisição, âncora `id="tabelaResultado"` — **não** é o `id="resultado"` das ações) e `fii_proventos.php?papel=X&tipo=2` (10 anos mensais, 1 req por fundo, âncora `id="resultado"`, sem tabela anual agregada).
  - ⚠️ **O DY publicado NÃO é reproduzível — nunca exibir.** Para MXRF11 o próprio Fundamentus dá três respostas (campo 13,32%, `Dividendo/cota ÷ preço` 12,19%, histórico 13,50%). O app calcula do histórico, que é auditável.
  - ⚠️ **O campo `Segmento` está errado** — classifica MXRF11 (papel/CRI) como "Logística" e joga 56% do universo em "Multicategoria"/"Outros". O tipo é **derivado** de `Qtd de imóveis`. Limite honesto: sem imóveis não separa papel de FoF.
  - ⚠️ **Zero-filler, 4ª vez na base:** a tabela de FII usa **zero**, nunca traço. 412 dos 560 trazem vacância 0,00%, a maioria por não ter imóvel. `metricasImovel` devolve `null` quando `qtd_imoveis === 0`. Fundo de tijolo com 0% é dado REAL (TRXF11, 97 imóveis, totalmente locado) — por isso o corte é pela contagem de imóveis, nunca pelo valor lido.
  - ⚠️ **Janela do DY é trailing 12 MESES, não "os 12 últimos pagamentos".** MXRF11 teve dois pagamentos em out/2025 → 13 pagamentos na janela. O método correto dá 13,50%; pegar os 12 mais recentes daria 12,46% e subestimaria o fundo. (Não sei dizer se o pagamento duplicado é distribuição extra real ou linha repetida na fonte — duas linhas idênticas na mesma data.)
  - ⚠️ **`cache.match()` e `cache.put()` CONTAM no limite de 50 subrequisições do Worker.** Fundo frio custa 3 (match+fetch+put), quente custa 1. A rota morria com "Too many subrequests" ao pedir 40 frios (~123). Resolvido com **orçamento** que degrada e sinaliza `truncado`, em vez de teto fixo — chamar de novo avança conforme o cache aquece.
  - **Cache:** edge (`caches.default`, 12h), mesmo padrão do `/bcb-serie`. Não usar Supabase (cota de egress). KV foi avaliado e dispensado: exigiria namespace + binding para economizar 2-3 requisições/dia.

## Verificação visual em navegador headless — REGRA

**Chamar `resize_window` ANTES de qualquer medição, e reportar o viewport usado junto com o resultado.** O navegador headless abre com viewport `0×0`: nesse estado `position:fixed; inset:0` vira 0×0, `min(96vw,600px)` colapsa para o padding, e elementos com `min-width` "sobrevivem" enquanto os sem `min-width` somem — o que produz um diagnóstico **invertido**. Verificação sem viewport declarado não conta como verificação.

O que continua válido sem viewport (não depende de layout): texto extraído do DOM, contagem de elementos, coordenadas internas de `viewBox` de SVG, `localStorage`, contagem de requisições de rede. O que **não** vale: qualquer afirmação sobre aparência, altura, largura, sobreposição ou "está bonito na tela".

Caso real (30/07/2026): dois gráficos do modal de FII eram esmagados de 106px para 51px por um `overflow-x:auto` dentro de um flex column, e a verificação anterior — feita com viewport 0×0 — não só não pegou como sugeria que o gráfico saudável é que estava quebrado.

## Linha de base das métricas de RV — 13/08/2026, commit `c0f5078` (pós-Bloco D)

Registrado ANTES dos Blocos C e E, que vão mexer nestes números de propósito. Sem esta linha, daqui a duas semanas um valor diferente não se distingue de regressão. Fonte: export `financas_2026-08-10.json`, cálculo com o código de `c0f5078`.

| perfil | métrica | **pós-D (base)** | pós-C | pós-E |
|---|---|---|---|---|
| **BR** | desdeInicio | **149,14** (0,88%) | 149,14 (sem venda) | **−1.081,09** (−5,24%) ¹ |
| | No mês | **−4.732,87** (−26,79%) ⚠️ | — | **−1.715,57** (−9,71%) est. |
| | No ano | **−4.732,87** (−26,79%) ⚠️ | — | **−1.715,57** (−9,71%) est. |
| | custo total | **17.034,03** | 17.034,03 · c/ custos **17.046,54** | 20.637,06 · c/ custos 20.689,07 ¹ |
| | composição | BBAS3 44,8 · CPLE3 25,6 · CXSE3 15,6 · ITUB4 13,6 · CSNA3 0,4 | | |
| **AU** | desdeInicio | **39,71** (2,06%) | 39,71 (sem venda) | **11,95** (0,41%) ¹ |
| | No mês | **−882,11** (−44,11%) ⚠️ | — | **−63,45** (−3,17%) est. |
| | No ano | **−882,11** (−44,11%) ⚠️ | — | **−63,45** (−3,17%) est. |
| | custo total | **1.924,90** | 1.924,90 · c/ custos **1.936,90** | 2.911,84 · c/ custos 2.929,84 ¹ |
| | composição | NAB 67,1 · QBE 32,9 | | |
| **US** | desdeInicio | **−418,06** (−25,06%) | −418,06 (sem venda) | **−418,06** (−25,06%) |
| | No mês | **127,70** (11,37%) ⚠️ | — | **127,70** (11,37%) est. |
| | No ano | **−1.249,78** (−111,31%) ⚠️ | — | **127,70** (11,37%) est. ✅ |
| | custo total | **1.668,56** | 1.668,56 (sem corretagem) | 1.668,56 |
| | composição | SPCX 90,1 · NVDA 9,9 | | |

**Pós-E medido em 15/08/2026, commit do Bloco E, export `financas_2026-08-15-2.json`:** o **−111,31% do US virou +127,70**, exatamente o valor previsto no diagnóstico abaixo antes de o fix existir — corrigiu, não mascarou. "No mês" e "No ano" coincidem nos três perfis porque a única foto-base disponível é a de julho nos dois casos; a tela mostra ambos, com o rótulo da base em cada um.

¹ **Decomposição aritmética do movimento de BR e AU (15/08/2026)** — atribuir a "aportes reais" por plausibilidade não bastava; segue a conta fechada, comparando `financas_2026-08-10.json` (pós-D) com `financas_2026-08-15-2.json` (pós-E).

Identidade usada: `desdeInicio = valorAtual − custo + realizado`, e `realizado = 0` (não há vendas). Logo `ΔdesdeInicio = Δvalor − Δcusto`.

**BR — ΔdesdeInicio = −1.230,23** (149,14 → −1.081,09)

| ativo | un novas | Σ(q×p) dos aportes | Δcusto | novas×preço | antigas×Δpreço | Δvalor |
|---|---|---|---|---|---|---|
| BBAS3 | +49 | 946,08 | 945,28 | 900,62 | −623,70 | 276,92 |
| ITUB4 | +44 | 1.695,72 | 1.695,35 | 1.716,00 | −108,87 | 1.607,13 |
| CPLE3 | +70 | 962,50 | 962,40 | 958,30 | −291,00 | 667,30 |
| CXSE3 | 0 | — | 0,00 | 0,00 | −177,80 | −177,80 |
| CSNA3 | 0 | — | 0,00 | 0,00 | −0,75 | −0,75 |
| **total** | | **3.604,30** | **3.603,03** | **3.574,92** | **−1.202,12** | **2.372,80** |

`novas×preço + antigas×Δpreço = 2.372,80`, idêntico ao Δvalor — a decomposição fecha com resíduo **zero**.

**A causa NÃO são os aportes.** Separando:
- **compras:** −28,11 (comprou por 3.603,03 o que hoje vale 3.574,92 — o preço caiu depois da compra)
- **preço nas ações que já tinha:** −1.202,12
- soma: −1.230,23 ✅

**98% da queda é variação de mercado na posição antiga.** Os aportes contribuíram com −28,11, ou 2%.

Três correções ao que se supunha: o aporte de ITUB4 não foi de 14 unidades e sim de **44** (30 em 14/08 + 14 em 15/08); **BBAS3 e CPLE3 também receberam aporte**, não só o ITUB4; e o custo subiu quase exatamente o que o valor subiu pelas ações novas (3.603,03 contra 3.574,92) — a hipótese de "custo subiu sem o valor acompanhar" **não se confirma**.

**AU — ΔdesdeInicio = −27,76** (39,71 → 11,95): QBE +19 un e NAB +13 un, Δcusto 986,94, novas×preço 976,52, antigas×Δpreço −17,34. Mesmo padrão, escala menor.

Dois detalhes de método:
- O resíduo de **−1,27** entre `Σ(q×p)` e `Δcusto` no BR **não é corretagem** — é arredondamento do `precoMedio` a 2 casas, ~0,3 por ativo. A corretagem não entra em `posicaoRV.custo`; ela vive em `custoComCustos`, que subiu 12,51 → 52,01 (Δ 39,50) no BR e 12,00 → 18,00 no AU.
- O **US é o controle limpo**: sem movimento no período, `desdeInicio` e `custo` ficaram idênticos (−418,06 e 1.668,56). Só "No ano" mudou. É o que isola o efeito do Bloco E de tudo o mais.

Os três perfis aparecem como **estimada** porque nenhum snapshot de julho tem `em` — e nunca terá. A janela exata só entra em setembro; ver a pendência de setembro/2026.

**DIAGNÓSTICO DA CAUSA (13/08/2026, feito ANTES do Bloco E de propósito — para não confundir "corrigiu" com "mascarou"):** o −111,31% do US não vem da dupla subtração dos aportes do mês. Vem de algo mais amplo: `ganhoAcoesEntreSnapshots` assume que a foto-base foi tirada em `iniStr`, e ela não foi. A base é o snapshot de um MÊS, gravado num dia arbitrário, e em "No ano" pode ser **meses depois** de `iniStr`. Reconstrução termo a termo do US:

```
foto-base escolhida: 2026-07   (janela de aportes: 2026-01-01 → hoje)
SPCX:  valorFim 1.126,09 − base 1.011,26 − aportes 1.377,48 + vendas 0,00 = −1.262,65
NVDA:  valorFim   124,41 − base   111,54 − aportes     0,00 + vendas 0,00 =    +12,87
       ganho −1.249,78 ÷ baseTotal 1.122,80 = −111,31%
```

O aporte de SPCX é de **20/06** — anterior à foto de julho, portanto **já dentro** dos 1.011,26 da base. Subtraí-lo desconta 1.377,48 de uma base que vale 1.011,26: subtrair mais que a base inteira é o que torna o percentual impossível. Não é arredondamento nem sinal trocado.

**Previsão verificável para o Bloco E:** removendo apenas esse termo, `−1.249,78 + 1.377,48 = +127,70` — exatamente o valor que "No mês" do US já mostra hoje, porque lá a janela começa em 01/07 e o aporte de junho fica de fora. Se o pós-E der +127,70 no ano do US, corrigiu; se der outro número, mascarou.

Consequência de escopo: com `em`, a base do ano passa a ser "desde a foto mais antiga do ano", não "desde 1º de janeiro". O rótulo na tela já diz `base: foto de DD/MM/AAAA` (Bloco B1), então isso fica honesto — mas é uma mudança de significado, não só de valor.

⚠️ **"No mês" e "No ano" já estão errados nesta base** — são os números que o Bloco E vai corrigir, não uma referência de correção. Todos saem com `janelaExata: false` (nenhum snapshot tem `em` ainda) e sofrem a dupla subtração de aportes. O **−111,31%** do US é a prova aritmética: posição comprada não perde mais que 100%. Ao comparar pós-E, esperar mudança GRANDE nessas quatro linhas — o que precisa ser investigado é `desdeInicio`, `custo total` e `composição` mudarem, não elas.

**Pós-C medido em 13/08/2026, commit `46274fa`:** `desdeInicio` NÃO mudou em nenhum perfil, porque ele lê `vendas[].resultado` e `vendas[]` está vazio nos três — a correção da corretagem de venda só aparece na primeira venda real. O que mudou foi a base de apuração: `custoComCustos` supera `custo` em R$ 12,51 (BR) e R$ 12,00 (AU); o US não tem corretagem registrada. Composição e custo de exibição inalterados, como previsto.

O que o Bloco C deve mexer: `desdeInicio` e `custo total` (corretagem entrando na base de apuração), e o resultado realizado quando houver venda. O que o Bloco C **não** pode mexer: composição, e o `custo` de exibição do card.

## `historico[]` é dado VERSIONADO — REGRA

Os snapshots mensais ganharam campos ao longo do tempo. **Foto antiga NÃO tem os campos novos**, e nunca vai ter — não há como retro-preencher o que não foi gravado.

| campo | existe desde |
|---|---|
| `mes`, `patrimonio`, `bancos`, `investimentos` | origem |
| `ativos[]` (detalhe por ativo) | **10/07/2026** (`9b82349`) |
| `em` (dia em que a foto foi TIRADA) | **11/08/2026** |
| `super` (ausente = não havia conta super; `patrimonio` já o inclui) | **28/12/2026** |

**Todo consumidor precisa tratar a ausência como caso explícito — nunca interpretar campo faltante como zero, vazio ou dia 1.**

Caso real (achado em 11/08/2026): o snapshot `au 2026-06` traz `investimentos: 995,85` e **não tem** a chave `ativos`. `rentabilidadeAcoes` escolhia a foto mais antiga do ano como base do ano e lia `h.ativos` como lista vazia — carteira vazia, portanto "sem base" — e **"No ano" morria em silêncio** em AU e US, mesmo havendo julho e agosto perfeitamente utilizáveis. O BR tinha o mesmo defeito com R$ 36 mil em `2026-06`. Não era carteira vazia: era recorte incompleto, lido como ausência de dado.

A confusão é a mesma família do antipadrão do `||` abaixo — **campo ausente e valor zero sendo tratados como a mesma coisa**. Aqui a correção foi `_fotoUtil` exigir `Array.isArray(ativos) && ativos.length > 0`, e a tela declarar "sem foto utilizável" em vez de sumir.

Ao acrescentar QUALQUER campo novo ao snapshot: registrar a data nesta tabela, e escrever no consumidor o que acontece quando o campo não está lá.

## Data em um fuso só não é verificação — REGRA

**`new Date("YYYY-MM-DD")` é meia-noite UTC, não meia-noite local.** Em fuso negativo isso vira o dia ANTERIOR, e `getMonth()` devolve o mês errado para todo lançamento do dia 1º.

```js
new Date("2026-08-01").getMonth()
  America/Sao_Paulo → 6 (julho)   ❌
  America/New_York  → 6 (julho)   ❌
  Australia/Sydney  → 7 (agosto)  ✅
  UTC               → 7 (agosto)  ✅
```

**O navegador de teste e o Leo estão em Sydney (UTC+10), onde o defeito NÃO reproduz.** Verificação em tela sozinha nunca ia pegar. **Testar sempre com `TZ` explícito — no mínimo `America/Sao_Paulo` e `America/New_York`**, já que o app tem perfis BR, AU e US e as datas são digitadas em três países:

```bash
for tz in America/Sao_Paulo America/New_York Australia/Sydney; do TZ=$tz npm test; done
```

**Use `mesDe(dataStr)` e `mesKeyDe(ano,mesIdx)` do `calc.mjs`** — comparação por string, imune a fuso. `_ymdC` faz o equivalente para data completa. Nunca `new Date()` sobre data sem hora.

Caso real (21/08/2026, Bloco H): o defeito estava em **6 filtros de mês + 1 intervalo de ano fiscal**, atingindo Dashboard, extrato, orçamento, gráfico de evolução, "investido no mês" e o PDF de notas fiscais. Medido nos dados reais: **5 lançamentos do AU sumiam de agosto — R$ 85,00 de receita, R$ 331,52 de despesa, R$ 246,52 de saldo distorcido** quando visto de São Paulo ou Nova York. Em Sydney o Δ era **zero**, o que serviu de controle: se a correção mudasse algo lá, teria quebrado outra coisa.

**Fuso do desenvolvedor não é fuso do usuário.** O bug era **latente** para o Leo (Sydney, UTC+10) e **ativo** para quem abrisse do Brasil: R$ 246,52 sumindo do saldo de agosto no perfil AU. **Dois usuários da mesma conta — Leo e Carol — veriam números diferentes para os mesmos dados, sem nenhuma forma de perceber**, porque cada um veria um total internamente coerente. Não há aviso possível para esse tipo de divergência; só não produzi-la. Por isso o teste com `TZ` explícito não é zelo extra: é a única forma de ver o que o outro usuário vê.

**A lição que dói:** `_ymdC` já existia no `calc.mjs` com comentário explicando exatamente este problema, e `faturaDeCompra` já usava `+"T00:00:00"` pelo mesmo motivo. **A defesa estava escrita, documentada e em uso — e mesmo assim não foi aplicada nos outros 7 lugares.** Documentar não propaga; varrer, sim. Ao achar um defeito de classe, varrer o repo inteiro pela CLASSE antes de dar por corrigido — foi assim que 1 virou 7 aqui, e 4 viraram 24 no Bloco D.

**Conhecidos e ACEITOS (não corrigir):** `calcValorAtualRF` (calc.mjs:62 e :78) e `serieRentabilidadeRF` (:1155) usam `new Date(inv.data)` para calcular DIFERENÇA em dias/anos. Classe diferente: o erro é de horas num divisor de anos, muda o rendimento na terceira casa, e mexer ali alteraria valores de RF sem necessidade. O `Math.min` do seletor de período de RF (App.jsx:2390) compara datas processadas do mesmo jeito nos dois lados, então é internamente consistente.

## Número gravado carrega FONTE — REGRA

**Todo dado de MERCADO em `profiles.data` carrega `fonteCotacao`: `"worker"` | `"bcb"` | `"manual"` | `"legado"`.** A trava em `salvarComRetry` (mesmo choke point da trava de base64) **remove** o que não tiver fonte reconhecida. Campos cobertos: `preco_atual`, `variacao_dia`, `dy`, `valor_dividendo`, `prox_dividendo`, `ex_dividendo`. Campos digitados pelo usuário — `precoMedio`, `quantidade`, `valorInvestido` — **não** entram: a trava é para número apurado de fonte externa.

Motivo (25/08/2026): a regra nº 4 ("números SEMPRE calculados em JS, nunca pela IA") estava sendo violada em **3 pontos**, e ninguém percebeu por meses:

| campo | como era pego | por que passou despercebido |
|---|---|---|
| `dy` | prompt sem unidade | o Leo notou porque a aritmética não fechava: "DY 0.0827%" com R$ 8,23/ano sobre R$ 9.945 |
| `valor_dividendo` | idem | nunca conferido |
| **`preco_atual`** | `"Preço de fechamento mais recente... {"preco_atual":number}"` | **INDETECTÁVEL** — R$ 18,60 e R$ 19,40 são igualmente plausíveis |

O `preco_atual` é o caso que justifica a regra: ele alimentava `valorAtual`, `lucro`, o patrimônio, a rentabilidade **e o snapshot mensal congelado por 24 meses**. Um preço alucinado não ficaria numa tela — viraria histórico.

**Vazio é informação; número alucinado não é.** Sem fonte apurada, o campo fica vazio e a tela avisa.

**ORDEM OBRIGATÓRIA — a parte perigosa do desenho:** a migração (`marcaFonteLegado`) roda ANTES da trava. Dry-run de 25/08/2026: sem ela, **22 de 22 ativos perderiam todo o dado de mercado**; com ela, 0. Há teste fixando essa dependência.

**Valores de origem duvidosa são APAGADOS, nunca convertidos.** Os 4 `dy` do BR estavam em fração (0,088 = 8,8%); multiplicar por 100 preservaria um número inventado só porque parece plausível. A distinção é a **fonte**, não o valor — o NVDA a `0,5` é percentual legítimo e sobrevive porque veio do Worker.

**⚠️ Snapshots anteriores a 25/08/2026 NÃO têm marca de origem e NÃO são auditáveis.** `historico[].ativos` guarda `{id, ticker, descricao, quantidade, valorAtual}` — nenhum campo de origem, e o preço unitário nem aparece explicitamente. Auditei em 25/08: os 9 ativos de RV têm hoje `variacao_dia` e `ultimaAtualizacao` (marca indireta do Worker), e os preços implícitos nos 6 snapshots são coerentes com a série e com o preço atual — mas isso só descarta alucinação GROSSEIRA. **Não há como confirmar nem descartar contaminação passada.** Decisão do Leo, correta: não mexer em snapshot por suspeita não confirmada.

## Existe helper? Consumir, nunca reescrever inline — REGRA

Quando já existe função para algo — `mesDe`/`mesKeyDe` (mês de uma data), `_ymdC` (data completa), `posicaoRV` (custo de RV), `valorMercado`/`valorAplicado` (valor de um ativo), `soAtivos` (posições vivas), `isRFAtivo` (é renda fixa) — **consumir**. Reescrever a mesma regra inline cria uma segunda definição que diverge da primeira no dia em que uma das duas for corrigida.

Caso constrangedor (21/08/2026): o **Bloco G2 criou uma chave de mês própria** (`mesAtualKey` inline no `divMes`) e o **Bloco H precisou desfazê-la três blocos depois** — dentro de uma série cujo tema explícito é eliminar duplicação de definição, e logo depois de eu ter unificado `isRFAtivo` por exatamente esse motivo. Escrever a regra não impede repeti-la; o hábito é olhar se já existe ANTES de escrever a expressão, não depois de o revisor apontar.

Histórico desta base, todos da mesma família: `isRFAtivo` duplicado em 6 lugares (B3) · duas definições de custo convivendo, `posicaoRV` vs soma crua de `valorInvestido` (B2/B3) · a cadeia `||` repetida em 24 pontos (D) · `mesDe` reescrito inline (G2→H).

## Número conferido de cabeça é a origem mais comum de falso alarme — REGRA

**Quando teste e código divergem, refazer a aritmética ANTES de assumir que o código está errado.** Nesta série aconteceu **3 vezes**, e **nas três o código estava certo** — o erro era meu, num número que eu "sabia" de cabeça e não conferi:

1. **Ganho realizado do BBAS3** — previsão mental de Δ que não batia com a soma real das vendas.
2. **`ganhoAcoesEntreSnapshots`** — atribuí o resultado à dupla subtração do mês antes de reconstruir termo a termo; a causa era outra e maior.
3. **`yieldCarteira`, custo total** (21/08/2026) — escrevi `10000` esperando `7700 + 2280`, calculando 57 × 40 como 2.300 porque confundi com o `valorAtual` do próprio fixture. O correto é **2.280**, e dois testes "falharam" por isso.

O padrão é sempre o mesmo: um número plausível, próximo do certo, tirado de outro campo que estava na mesma tela. Multiplicação e soma de duas parcelas são onde mais escorrega.

Procedimento: rodar a conta isolada (`node -e`) com os valores exatos do fixture, comparar, e só então decidir quem está errado. Custa 20 segundos e evita "corrigir" código correto — que é a forma mais cara de errar, porque introduz um bug real onde não havia nenhum.

## Correção de número: PREVISÃO ESCRITA ANTES DO FIX — REGRA

**Ao corrigir um número errado, escrever antes o valor esperado depois da correção, com a aritmética que o produz.** Sem isso não há como distinguir *corrigir* de *mascarar*: o sintoma some nos dois casos, e "o número absurdo desapareceu" é evidência fraca — qualquer mudança que zere um termo faz o absurdo sumir.

O procedimento:
1. Reconstruir o cálculo **termo a termo** até achar qual parcela produz o valor impossível.
2. Escrever a previsão como conta: *"removendo esse termo, X + Y = Z"*, e registrar Z **no CLAUDE.md ou no teste**, com data, antes de tocar no código.
3. Depois do fix, conferir contra Z. **Bateu exatamente → corrigiu. Deu outro número → parar e reportar**, mesmo que o novo número pareça razoável.

Caso real (Bloco E, 13–15/08/2026): "No ano" do US marcava **−111,31%**, impossível para posição comprada. A reconstrução mostrou o termo culpado — um aporte de 20/06 de R$ 1.377,48 sendo descontado de uma foto-base de julho que valia R$ 1.011,26, ou seja, subtraindo mais que a base inteira. Previsão registrada antes do fix: `−1.249,78 + 1.377,48 = +127,70`, e a observação de que esse valor coincidiria com o "No mês" já exibido. Depois do fix: **+127,70**, na tela e no teste. O teste que fixava o valor errado foi convertido em teste do valor previsto, mantendo o antigo como documentação do mecanismo.

Vale para qualquer correção de valor exibido — não para refactor sem efeito numérico, onde o critério é o oposto (Δ zero verificado antes de aplicar, como no Bloco D).

## Diff de JSON: comparar com chaves ORDENADAS — REGRA

**`JSON.stringify` ingênuo produz falso positivo em diff de dados.** A ordem das chaves de um objeto muda em qualquer round-trip `parse`/`stringify` — que é exatamente o que o save na nuvem, a restauração e o export fazem. Dois objetos com os mesmos valores viram strings diferentes.

Comparar sempre com chaves ordenadas em **todas** as profundidades:

```js
const canon=o=>JSON.stringify(o,(k,v)=>
  (v&&typeof v==="object"&&!Array.isArray(v))
    ? Object.fromEntries(Object.keys(v).sort().map(x=>[x,v[x]]))
    : v);
canon(a)===canon(b)   // ← isto compara DADO
```

Caso real (15/08/2026, verificação do F2): o diff ingênuo acusou **6 campos alterados** — `br.transacoes`, `au.transacoes`, `au.recorrencias` e o `aportes` do ITUB4 entre eles. Comparação canônica: **zero mudanças reais**. O `aportes` tinha virado `{data,preco,corretagem,quantidade}` em vez de `{data,quantidade,preco,corretagem}`, mesmos valores. Reportar aquilo como corrupção teria disparado uma investigação inteira sobre nada.

## Auditoria de dados usa SEMPRE o export mais recente — REGRA

Os exports em `~/Downloads/financas_*.json` são a única janela para os dados reais do Leo (o Supabase exige login, que o Claude não faz). **Pegar sempre o mais novo — `ls -t ~/Downloads/financas_*.json | head -1` — e citar o arquivo usado junto com a conclusão.**

Conclusão sobre "quantos casos existem" tem prazo de validade, porque o app está em uso diário. Caso real (13/08/2026): a corretagem de compra aparecia em **1 de 22 ativos** no export de 05/08 e em **5 de 22** no de 10/08 — cinco dias de uso normal quintuplicaram a amostra. A frase "o caminho nunca foi exercido com dado real", escrita com base no arquivo velho, já era falsa quando foi escrita.

Vale também para a decisão de fazer ou não um dry-run: "não há caso na base" medido num export de uma semana atrás não é evidência de que não há caso hoje.

## Validação nova roda contra os dados REAIS antes de ser ligada — REGRA

**Escrever a regra, rodá-la em modo seco sobre a base real, reportar a contagem, e só então ligar.** Fixture sintético não pega o que a base real contém: quem escreve o teste escreve os casos que imaginou, e o defeito mora justamente no caso que não foi imaginado.

Caso real (11/08/2026): a validação de "estado impossível" no cadastro de investimento barra RF que tenha ticker ou preço médio. O formulário de renda fixa grava **`precoMedio: 0`** — se a regra tratasse "tem PM" como `Number.isFinite(pm)` em vez de `pm > 0`, os **18 CDBs** do Leo seriam barrados na primeira edição. Nenhum fixture escrito à mão teria `precoMedio: 0` num CDB, porque quem escreve o fixture pensa "CDB não tem PM" e omite o campo. O dry-run mostrou 0 de 22 reprovando; sem ele, o bloqueio teria ido para produção quebrando a edição de 82% da carteira.

Vale para qualquer regra que passe a REJEITAR algo: validação de formulário, filtro, constraint, migração destrutiva. O dry-run é barato; descobrir pelo usuário travado não é.

## Antipadrão do `||` com zero — REGRA

```js
valorAtual || valorInvestido || valor || 0     // ⚠️ NUNCA para dinheiro
```

**`0` é falsy, então o `||` pula todo campo zerado e pousa no primeiro campo não-zerado — que costuma ser o campo podre.** A cadeia parece um fallback ("usa o melhor disponível"); na prática é "usa o primeiro que não for zero", e zero é um valor legítimo em dinheiro, não ausência de dado.

**Três ocorrências até agora, sempre com dias entre o defeito e a descoberta:**

1. **CXSE3 (23/07/2026)** — `saveInv` na edição preservava um `valorInvestido` velho; o card dividia o ganho por ele e mostrava +34,8% onde a conta dava 24,6%.
2. **Os 8 totais de patrimônio (11/08/2026)** — ao introduzir ativo encerrado, os totais "somavam zero" só porque todos os três campos estavam zerados. Bastaria um sobrar podre para o encerrado voltar ao patrimônio. Resolvido com filtro explícito pela flag (`soAtivos`), não pela zeragem.
3. **Rentabilidade com ativo encerrado (11/08/2026)** — um `valor:9999` esquecido virou **"rentabilidade R$ 11.299,00" numa carteira de R$ 1.300**. Passou 242 testes e o build; apareceu só na tela.

**Regras:**
- Para valor monetário, escolher a fonte por **condição explícita** (`x != null ? x : y`) ou por **flag de estado**, nunca por `||` encadeado.
- Estado (encerrado, inativo, arquivado) se testa pela **flag**, jamais inferindo de valores zerados.
- Quando um registro sai de circulação, ele contribui com **zero explícito**, não com "o que sobrou nos campos".

**Método que pegou o caso 3, e que os testes não pegaram: plantar um campo podre DE PROPÓSITO no seed.** Um fixture "limpo" (todos os campos coerentemente zerados) passa em tudo e não prova nada — ele testa o caminho feliz de um bug cuja essência é a incoerência entre campos. Ao verificar qualquer coisa que dependa de fallback, semear um valor absurdo (`9999`) no campo que deveria ser ignorado: se ele aparecer na tela, o fallback está errado.

## "Commitado ≠ no ar" — REGRA

**Nenhum relatório de trabalho concluído vale sem o artefato identificado.** Dizer "pronto", "commitado" ou "corrigido" sem nomear O QUE exatamente está onde é relatório vazio — e pior que vazio, porque autoriza um teste que não testa nada. O artefato é um destes três, explícito:

- **hash do bundle** publicado (`index-<hash>.js`), quando a afirmação é sobre o app no ar;
- **commit presente no remoto** (`git log origin/main`), quando é sobre código entregue — commit local **não** é entrega, `git commit` não dispara deploy nenhum;
- **número medido na tela**, quando é sobre comportamento.

Ao terminar qualquer trabalho, dizer também o que FALTA para ele chegar ao usuário. Se o passo seguinte é `git push`, dizer isso na mesma frase em que se diz "pronto".

Caso real (10/08/2026): a trava anti-base64 foi commitada em `89b1499` e reportada como "código pronto e commitado", com lista de arquivos. Os 3 commits nunca foram para o remoto. O Leo montou um teste de produção — anexar foto real, medir a aba Network — contra o bundle `index-022357da.js`, que era o build de `120773e`, anterior à trava e a todo o trabalho de FII. O teste "falhou" e não mediu nada sobre a trava; a Vercel tinha publicado corretamente o que existia no remoto. O diagnóstico da falsa falha custou uma rodada inteira. Confirmação barata que teria evitado tudo: `git log origin/main..HEAD` antes de anunciar, e comparar o hash do bundle esperado com o carregado.

## Fluxo de trabalho com o Leo

- Mostrar o diff e explicar o que mudou ANTES de commitar.
- Rodar testes do `calc.mjs` antes de qualquer commit que toque em lógica financeira.
- Mudanças pequenas e incrementais > reescritas grandes.
- Leo espera pensamento crítico: apontar riscos e alternativas, não apenas executar.
- Responder em português (brasileiro).

## Visual, apelidos e recorrente variável — 28/12/2026

- **Celular (≤600px):** abas em grade de 5, topo não fica fixo, campos com fonte 16px (evita zoom no iOS). Lançamento rápido nasce fechado (`quick_aberto` no localStorage); card de recorrentes fica ACIMA da lista, fechado em uma linha (depois da lista ele sumia em mês cheio).
- **`origem`** = texto original do extrato, gravado no lançamento importado. `criarApelidos` repete o nome que o usuário deu; linhas genéricas (transfer, PIX etc.) não ensinam.
- **Recorrente variável:** mesmo nome e valor até 35% diferente, ±5 dias. Já lançada → entra como repetida, com opção "Corrigir o lançado". Ainda não lançada → `casarRecorrencias` grava `recorrenciaId` (só frequência mensal).
- **`SeloIA`** nos blocos de análise de investimentos gerados por IA.

## Super (Cbus) — 28/12/2026

- **`perfil.supers[]`, FORA de `bancos`**, para nunca entrar em Saldo Bancos, extrato ou seletor de conta. Entra no patrimônio em 4 lugares via `totalSuper` (tela, consolidado, checagem e gravação da foto mensal).
- O usuário digita o SALDO do site; `periodosSuper` (calc.mjs) calcula `rendimento = variação − contribuição cheia + descontos`. Contribuição em branco (`null`) → rendimento `null`, nunca zero nem a variação inteira. `rendInformado` vence o cálculo e a diferença aparece em `falta`.
- `converterEmSuper` tira os lançamentos e recorrências da conta e guarda em `antigos`; `desfazerSuper` devolve.
- **Modal nunca dentro de `Card`:** o `backdrop-filter` do Card prende `position:fixed` dentro dele (achado no teste).
- **Incolink / ACIRT** (na tela: "Redundancy") = item de `supers` com `tipo:"incolink"` (sem `tipo` = super). Não rende dentro da conta: `resumoIncolink` trata variação + saques como contribuição. Dividendo anual cai no banco: receita comum com `superId`; os totais por ano saem dessas transações, nada é gravado em dobro. `contaPresa(tipo)` decide o que vai para `supers`.
- **Dividendos:** `resumoDividendos` serve aos dois tipos. Super: `s.creditos[]`, só registro (o saldo do site já vem com ele; nunca vira transação). Redundancy: receitas com `superId`. A % (`pctDividendo`) usa `baseDiv`, senão a média dos saldos dos 12 meses, senão o saldo mais perto, e a tela diz qual. `rendInformado` ficou só para dado antigo.

## Previsão de saldo — 31/12/2026

- **Uma conta só:** `preverSaldo` (calc.mjs) monta os eventos e `projetarFluxo` soma. Aba **Previsão** e resumo do Dashboard passam por `dadosPrevisao` (App.jsx). Não criar outra projeção: ideias 4 (cenários) e 5 (patrimônio) partem daqui.
- **Cartão:** o ponto de partida são só as contas de dinheiro. A dívida do cartão sai uma vez, no vencimento de cada fatura; pagamentos, estornos e saldo inicial abatem da mais antiga. Somar o saldo do cartão E a fatura conta em dobro.
- **Recorrente vencida e não lançada** entra amanhã. Lançada em outro dia do mesmo mês não repete.
- **`gastoMedio`:** 3 meses fechados, sem recorrentes, parcelas e movimentos internos. Sem mês fechado → `null`, nunca zero.
- **Corrigidos em `ocorrenciasRecorrencia` (vale também para o push):** mensal com `inicio` de mais de ~17 meses sumia; quinzenal sem `inicio` ignorava `ultimoLanc` e podia errar a semana.
- `pisoPrevisao` fica no perfil (sincroniza); `prev_gasto` só no aparelho.

## Orçamento pelo ciclo de pagamento — 31/12/2026

- `orcamentos[].periodo`: `mensal` | `semanal` | `quinzenal`. **Ausente = mensal** (todo orçamento anterior a esta data).
- `perfil.ancoraCiclo` (uma data em que o pagamento caiu) dá o dia da semana e a fase da quinzena; uma só por perfil. No AU do Leo: quarta, então o ciclo é quarta a terça e o overtime de sexta (em dinheiro) cai no mesmo ciclo.
- `cicloDe` e `orcamentoNoCiclo` (calc.mjs). O "por dia" inclui hoje e desconta as recorrentes da categoria que ainda vencem no ciclo (`datasAVencer`, a mesma da previsão).
- Mês diferente do atual no seletor: não há ciclo; o limite é convertido por `salarioMensal` e comparado ao gasto do mês. O total "Orçado" também é convertido.

## Regras de categoria na importação — 31/12/2026

- `perfil.regrasImportacao[]` = `{id,tipo,texto,categoria,bancoId|null}`. `bancoId` é **condição** (só vale no extrato daquela conta), nunca destino.
- Tudo em `src/extrato.mjs`: `regraCasa` (sem acento, começo de palavra; até 3 letras exige palavra inteira), `acharRegra` (texto mais longo vence, depois a que tem conta), `salvarRegra` (mesmo texto+tipo+conta atualiza), `categorizarItens`.
- **Ordem:** escolha à mão (`manual`) → regra → histórico aprendido → palavras conhecidas → "Outros". `categorizarItens` roda dentro de `marcarImport`, então trocar a conta ou inverter o sinal recalcula tudo, menos o `manual`.
- Regra **não** altera lançamento antigo, **não** desmarca nem marca repetido e **não** aceita categoria interna (transferência exige as duas pontas).

## Cenários "e se" — 31/12/2026

- `compararCenario(entrada, ajustes, gm)` (calc.mjs) roda `preverSaldo` duas vezes com a MESMA entrada da aba (`dadosPrevisao().entrada`). Não existe segunda fórmula de projeção.
- **Nada é gravado:** os ajustes vivem no `useState` do `CenarioCard` e somem ao sair da aba. Salvar cenários só se o Leo pedir.
- `rec.muda={desde,valor}` só existe dentro da simulação; a ocorrência já vencida mantém o valor antigo. Valor 0 = cancelar.
- Cortar categoria liga o gasto do dia a dia nos DOIS lados; ligar só no cenário inventaria uma piora.
- "Guardar" reduz o saldo das contas; o total guardado só aparece se as contas não ficarem negativas nos 12 meses.

## Patrimônio projetado — 31/12/2026

- `projetarPatrimonio` / `somarProjecoes` / `sobraMensal` (calc.mjs); `PatrimonioCard` na aba Previsão. Config em `perfil.projecao={min,max,poupanca,taxa}`, uma por país.
- **Tudo em dinheiro de hoje:** `taxa` é rendimento ao ano ACIMA da inflação, hipótese editável (3), não dado de mercado. Fraco/bom = aporte do mês fraco/bom e taxa ∓3 pontos.
- As contas NÃO esticam a sobra mensal por anos: ficam no saldo de hoje mais a poupança, sem ganho real. Super e redundancy ficam fora.
- "3 países juntos" compara o plano com a sobra da previsão (`sobraMensal` ignora recorrentes de categoria interna, senão o aporte sairia duas vezes). Só faz sentido somado: a renda é ganha na Austrália e investida no Brasil.
- Arrendamento da terra: a arrendatária está em recuperação judicial; tratar como renda que pode falhar (só no mês bom).

## Bens e dívidas — 31/12/2026

- `perfil.bens[]` = `{id,lado:"bem"|"divida",tipo,nome,atualizacoes:[{id,data,saldo}],varAno|parcela}`. Mesmo formato do super: valor de hoje = `saldoSuper`. Card na aba Bancos.
- **`patrimonioLiq` continua sendo só DINHEIRO** (contas + investimentos + super) e é o que vai para `historico[].patrimonio`, relatório e gráfico de evolução. Bens entram só no total do topo do Dashboard, no consolidado e na projeção. Motivo: cadastrar um terreno não é ganho do mês. Nenhum campo novo na foto mensal.
- Passado de bens sai das próprias `atualizacoes` (`bensEm`); sem valor na época → `null`, e o ponto some do gráfico da projeção.
- `varAno` (veículo e barco −10, terra 0) é hipótese inicial editável, sem inflação. Dívida cai a `parcela` por mês SEM juros: otimista, a tela avisa.
- Cartão de crédito não entra aqui: já é `bancos`.

## Gasto do dia a dia por categoria — 31/12/2026

- `perfil.gastoFora[]` = nomes das categorias fora da média (`gastoMedio(...,fora)`). Achado com dado real do Leo: média de A$ 12.773,84/mês com "Visa" (3.385,47) e "Aquisiçao de bens" (1.965,90) repetidas para sempre; a previsão de 12 meses dava −71 mil.
- O app só AVISA "só em setembro: pode ser gasto único"; nunca desmarca sozinho.
- `porCategoria` = só as marcadas (usada no cenário); `todas` = lista completa da tela.

## Cartão pago aos poucos — 31/12/2026

- **Toda `receita` no cartão abate a fatura** (`totalPagoFatura`), qualquer categoria. Antes só valia "Pagamento de fatura": a transferência feita na aba Bancos baixava o "Usado" e deixava a fatura aberta. `faturasCartao` (calc.mjs) é a conta da aba Cartão e bate com `preverSaldo` (há teste); saldo inicial entra nas duas.
- Card "Já paguei e a fatura continua aberta" (`ConferirCartao`): `pagamentosSoltos` só SUGERE saídas sem entrada no cartão; `ligarAoCartao` age no que o usuário marcou (as duas pontas com o mesmo `pagamentoFaturaId`). "Visa" sozinho nunca é tratado como cartão: no perfil do Leo é a categoria do visto.
- Acerto pelo saldo do banco só no sentido "o app cobra a mais" (receita no cartão, categoria interna). Se o banco cobra mais, faltam compras: o app avisa e não lança nada.
- Transferência da aba Bancos tem campo de data (vazio = hoje, calculado na hora de lançar).

## Guia do app (botão ❓) — 31/12/2026

- Texto em `src/ajuda.mjs` (`TEMAS`), tela em `AjudaModal`. `[[nome]]` = rótulo da tela; `tests/ajuda.test.mjs` falha se ele sumir do App.jsx. O teste garante que o NOME existe, não que o passo continua certo: **mudou um fluxo, releia o tema dele.**
- `aba` é o índice em `TABS`: mudar a ordem das abas exige corrigir aqui.

## "O que mudou" — tutorial dentro do app — 01/01/2027

- **Toda entrega que muda algo que o Leo faz ou vê ganha um item em `src/novidades.mjs`, na MESMA branch.** Correção pequena não entra: aviso demais ninguém lê. No máximo 3 aparecem por vez; mais nova primeiro; nunca reutilizar id.
- `NovidadesCard` (topo, uma vez) e `Tour` (destaca o elemento com `data-tour="…"`). Rever pelo ❓. Só mostra: nunca toca em botão nem muda dado. O que já foi visto fica em `br.novidadesVistas` (vale no celular e no computador; ver na versão de teste também conta).
- `seFalta` é obrigatório: se o elemento não está na tela, o balão diz por quê. `precisa:"banco"` esconde de quem não tem banco conectado.
- `tests/novidades.test.mjs` falha se o `data-tour` ou o nome citado sumir. Ele NÃO garante que o passo faz sentido: seguir o tutorial no navegador (390 e 1200 px) antes de entregar.
- Arquivo de teste novo precisa entrar na lista do script `test` do package.json; sem isso ele não roda e ninguém percebe.

## Conferir com o banco (Pluggy Passport) — 31/12/2026

- **No banco é só leitura; no app, só o que o usuário toca (com Desfazer); só perfil BR.** Nada entra sozinho: se a Pluggy responder pela metade, um lançamento automático apagaria ou duplicaria CDB. `api/bancos.mjs` (função do Vercel, sobe com o push; NÃO é o Worker) → `CompararBanco` na aba Investimentos > Renda Fixa. O débito na conta é opção, desligada por padrão.
- **Trava:** o login do Supabase é aberto a cadastro, então token válido não basta. `BANCOS_USER_ID` (uuid do dono) tem que bater; vazio → ninguém entra. Não afrouxar.
- Variáveis no Vercel: `BANCOS_USER_ID`, `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEMS` (itemIds separados por vírgula). Mudou variável → precisa de novo deploy. Nunca `VITE_*`: iria para o navegador.
- A resposta não leva CPF, titular nem número de conta. Pluggy: `amount` = bruto, `balance` = líquido; comparar com o bruto, que é o que o app calcula. IPCA+x vem `rate` 100 + `fixedAnnualRate` x.
- `compararRF` (src/banco.mjs), em 2 passadas: 1ª exata (taxa ou vencimento diferente não casa; taxa igual sozinha não basta); 2ª "parece o mesmo" (valor aplicado + outro campo, ou data + taxa), e a tela mostra em amarelo o campo que difere. Até ~2 dias de juros de diferença é normal: o dado do banco é da véspera. O que não casa aparece nas listas "Só no banco" / "Só no app".
- Chave pública do Supabase agora mora em `src/supaPublico.mjs` (App e função usam a mesma).
- **Um botão só, "Deixar igual ao banco" (01/01/2027).** Antes havia "adicionar" e "é um que já está no app" lado a lado, e o Leo duplicou R$ 7.457 tocando no primeiro. Não voltar a pôr escolha por CDB. `planoBanco` monta a lista (corrigir / colocar / tirar repetido), `montarAjustes` + `aplicarAjustes` gravam e desfazem. Só sugere tirar o que é repetido de um CDB que está no banco (valor ±1%, compra ±31 dias, mesmo índice, sem nome de outro banco); resto fica em "Só no app". Banco incompleto → lista vazia. Ao tirar, sobra UMA saída na conta.
- **Busca automática (01/01/2027).** `useBanco` (App.jsx) pergunta ao abrir ou voltar ao app, no máximo 1x a cada 6h por aparelho (`banco_cache:<uid>`, apagado no logout); 403 → 24h sem perguntar; erro da busca automática é silencioso. `AvisoBanco` aparece em qualquer aba só se há ajuste, ou se o banco parou de mandar dados (>5 dias). **Buscar é automático; gravar exige o toque.** `analisarBanco` é a conta única do aviso e do quadro.
- **Lançamentos da conta (01/01/2027).** `api/bancos.mjs` lê `/v2/transactions` (a `/transactions` antiga acabou em 31/12/2026), 60 dias, só conta BANK; PENDING vem com `pendente:true`, aparece em "em processamento" e nunca é importado; `lancamentos:null` = falhou, nunca lista vazia. Data vem em UTC: `diaBR` converte para GMT-3, e meia-noite exata é só data. `lancamentosDoBanco` (src/banco.mjs) alimenta a MESMA tela de revisão do extrato (`RevisarImport`, `info.doBanco`), com `fitid:"pl_<id>"`.
- **O saldo do banco é a prova, e no MESMO DIA** (até o último dia que o banco mandou; o que foi lançado no app depois fica em `depois`). Só avisa se importar APROXIMA do saldo. Caso real de 01/01/2027: 11 linhas "novas", app já em 3,84; importar levaria a −2.510,93 porque o dinheiro já estava lançado de outro jeito. Nesse caso tudo vem desmarcado e a faixa diz "Não importe". Nada antes do 1º lançamento da conta no app.
- **O saldo do banco pode ser mais novo que a lista dele** (`diaDoSaldo`): procura o dia, até o do recebimento, em que o app fecha no centavo; se nenhum fecha, usa o último dia da lista e mostra a diferença. Nunca escolher "o mais perto".
- **`conferirConta` / `ConferirContaModal`:** acha de onde vem a diferença. Cada lançamento cai em um grupo só e `dif = centavos + soBanco + soApp + inicio` (há teste da identidade). Banco manda 1 ano para isso; a importação continua em 60 dias. "Acertar só os centavos" mexe no `saldoInicial`, só se a diferença for menor que 1.
- `proprio:true` = a outra ponta é o titular (o servidor compara os nomes e NÃO manda o nome): categoria "Transferência", nunca renda ou gasto.
- `perfil.bancoLancFora[]` = `fitid` das linhas desmarcadas na revisão. Compra/resgate de CDB no extrato vira "Aplicação"/"Resgate" (`categoriaInvestimento`, vale também para arquivo); regra do usuário vence.
- **Vários bancos (01/01/2027).** `perfil.bancoConexoes[]` = `{id: Item ID, bancoId: conta do app}`. `analisarBanco` devolve `conexoes[]` (banco, conta, paradoDesde); a conta vem do vínculo ou, sem ele, dos CDBs que casaram. Uma conta do app = uma conexão. Tudo na tela passa por `analise()`/`lancDe()` (App.jsx): `lancamentosDoBanco` e `conferirConta` recebem `[UMA conexão]`.
- Conexão com erro, ou sem conta quando há outras → nada é sugerido DELA, sem bloquear as demais. CDB de duas contas conhecidas e diferentes só casa se TODOS os campos baterem; quase igual em outra conta → `parecido`, vem desmarcado com aviso.
- **Item ID colado no app** vai no cabeçalho `X-Conexoes` e soma ao `PLUGGY_ITEMS` (até 5). Só é gravado depois que a Pluggy responde. Client ID/Secret colado por engano é ignorado no servidor. `BANCOS_USER_ID` continua sendo a trava.
- **Conexão com mais de uma conta corrente (XP real: R$ 0,00 e R$ 6,42):** no app é uma conta só. `contaCorrente` soma os saldos, junta os lançamentos e tira o par que só passou de uma para a outra (mesmo valor, sentido oposto, ±1 dia). Uma delas sem lançamentos (`null`) → nada é comparado.
- **Nome de banco: marca ≠ razão social.** A XP manda "BANCO VOTORANTIM" e o Leo cadastrou "Banco BV"; quase entrou em dobro. `MARCAS` traduz os conhecidos. Para os desconhecidos, mesmo valor (±1%) e data (±5 dias) de um CDB que está só no app → `parecido`: avisa e vem desmarcado.
- **Conta nova no app** (sem lançamentos, ou só com movimentos de `CAT_INTERNAS` e sem saldo inicial): traz 60 dias e `fecharSaldo` calcula o saldo inicial, gravando `bancos[].saldoAuto` = dia em que a conta começa. Depois só recalcula se CADA lançamento tiver par dos dois lados; sobra de qualquer lado → a diferença fica à vista. Mudar o saldo inicial à mão apaga `saldoAuto`. Conta sem `saldoAuto` nunca é mexida.
- Transferência entre dois bancos conectados: "foi para X" cria as duas pontas e o banco X reconhece a dele; importada dos dois lados sem ligar, as duas ficam em "Transferência" (há teste).
- Ações/fundos vêm com `codigo`, `quantidade`, `unitario` e só aparecem numa lista. O preço médio provavelmente NÃO vem (o Open Finance não o exige para renda variável): não preencher com `amountOriginal` sem conferir.
- `perfil.bancoFora[]` = ids da Pluggy de CDBs resgatados/apagados no app: o banco ainda os mostra por uns dias e o aviso os sugeriria de volta.
- Passport grátis não tem "conectar pelo app": `GET /items` vem vazio e o widget é de plano pago; banco novo precisa do itemId copiado do site.
- **`naDataDoBanco`: compara no MESMO DIA.** O valor do banco é de um dia anterior; a função acha UM dia comum em que 3 ou mais CDBs batem no centavo (senão compara com hoje, como antes). Provado em 31/12 com 4 CDBs reais do C6: todos iguais no fechamento de 28/12. O C6 CORTA os centavos, não arredonda. Não trocar `valorAtual` pelo valor do banco: ficaria dias atrasado e a próxima atualização desfaria.
- **"X% do CDI" = taxa do dia × X%, não potência** (`compoeFatorDiario`, corrigido em 31/12). Previsto antes do fix: CDB de 2.409 a 101,5% iria de 2.913,0515 para 2.913,049 e bateria com os 2.913,04 do C6. Bateu. O efeito é de centavos, nada retroativo nas fotos.
## CDI e IPCA direto do Banco Central — 31/12/2026

- **O BCB responde 403 a tudo que sai da Cloudflare desde o começo de dez/2026** (medido em 31/12: Worker 403 nas séries 12, 433 e 7478; direto, 200). O app caía em silêncio na fórmula fixa ("≈ taxa fixa aproximada"). Agora o navegador busca direto (`urlSerieBCB`/`lerSerieBCB`; a API manda CORS `*`) e o Worker é só reserva.
- Prova com dado real do C6 (31/12), CDB de 2.409,00 desde 06/08/2025 a 101,5% do CDI: fórmula 2.908,03 · série real 2.914,55 · banco 2.913,04. A sobra de 1,51 é um dia de CDI: o dado do banco é da véspera.
- Cache de 12h só grava se CDI **e** IPCA vieram.
