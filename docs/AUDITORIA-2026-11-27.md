# Revisão do Bupin em novembro de 2026

> Estado histórico de 27/11. Correções aplicadas e pendências restantes: [CORRECOES-2026-11-29.md](CORRECOES-2026-11-29.md).

Revisão de 27/11/2026, horário de Brasília, sobre o código da workspace e o site https://bupin-app.vercel.app. O site está ativo. A correção da mãozinha foi publicada no commit `73a2b0b`, com deploy concluído na Vercel e visibilidade confirmada no navegador.

A prioridade é corrigir as permissões administrativas no banco e o monitoramento do Supabase, depois tratar os erros de uso e os controles de qualidade. Os riscos de permissão abaixo são conclusões sobre o SQL versionado; a confirmação das regras atualmente instaladas exige acesso administrativo ao banco. A publicação desta sessão alterou somente `src/routes/lp.css`.

## Verificações realizadas

| Verificação | Resultado |
| --- | --- |
| Build para Vercel | `npm run build:vercel` passou |
| Testes automatizados | 69 testes passaram em 21 arquivos |
| TypeScript | `npx tsc --noEmit` falhou com 15 erros |
| Lint do diretório src | 213 erros de formatação e 9 avisos de Fast Refresh |
| Dependências | `npm audit --omit=dev` apontou 2 pacotes com classificação alta e nenhum crítico |
| Página inicial | Mãozinha visível com movimento reduzido; nenhuma imagem quebrada ou erro de console observado |
| Layout móvel | Sem transbordamento horizontal nas larguras de 390 px e 320 px |
| Painéis sem sessão | `/admin` e `/super-admin` redirecionaram para `/auth` |
| Consultas anônimas privadas | Nenhuma linha retornada nos acessos limitados a tenants, tags, papéis, leads, contatos do cardápio, eventos, chamadas e produtos brutos |
| Mídias dos produtos públicos | 18 referências verificadas com HTTP 200 |

As consultas anônimas são verificações pontuais de leitura. Elas não demonstram isolamento entre dois donos autenticados, nem validam uploads, alterações administrativas ou todas as policies. Os formulários de contato e as chamadas de equipe não receberam dados artificiais durante esta revisão.

## Publicação da mãozinha

O CSS anterior aplicava `display: none` ao indicador quando `prefers-reduced-motion: reduce` estava ativo. Esse estado foi observado no navegador da verificação. O commit publicado mantém o indicador visível, com opacidade completa e sem animação nesse modo. A regra de animação dos demais visitantes foi preservada.

Código: `src/routes/lp.css:583`. [Commit publicado](https://github.com/regpark97/menu/commit/73a2b0b6cb07d866bd711e7ac458b765d3a9d75c).

## Achados de prioridade alta

### Dono pode alterar plano e ativação no SQL versionado

`drizzle/migrations/0000_migration.sql:36` concede UPDATE na tabela inteira de estabelecimentos a usuários autenticados. A policy em `:45` limita quais linhas o dono pode atualizar, mas não quais colunas. Não há, nas migrations revisadas, proteção adicional para `plan` e `active`.

Se essas regras estiverem instaladas no banco, o dono pode chamar a API diretamente e mudar o próprio plano ou reativar seu estabelecimento, mesmo que o painel não ofereça esses controles. Restringir as colunas editáveis pelo dono ou criar um trigger que reserve os campos administrativos à equipe. Validar com dois usuários de teste e um super admin em ambiente separado.

### Criação de produto pode contornar a moderação de mídia

A policy `manage products` permite INSERT do dono no próprio estabelecimento (`drizzle/migrations/0000_migration.sql:99`). A proteção `products_guard_moderation` foi registrada somente como BEFORE UPDATE (`:117` e `supabase/fix-moderation-trigger.sql:40`).

Um INSERT direto com `media_url` e `media_gallery` preenchidos não passa por esse trigger. A view pública filtra disponibilidade e ativação, sem exigir status de moderação. Se o banco corresponder ao SQL versionado, uma mídia pode ser publicada já na criação do produto. Tratar INSERT e UPDATE de forma explícita, preservando o fluxo de mídia pendente e a exceção de super admin.

### Entradas públicas precisam de limites no servidor

O formulário da landing insere diretamente em `leads`; a policy permite INSERT com `with check (true)` (`drizzle/migrations/0006_leads.sql:19`). Os contatos do cardápio têm validação de formato, mas não limite de frequência (`0012_menu_gate.sql:19`). A telemetria aceita eventos de tenant ativo sem teto de volume.

A RPC de chamada de equipe verifica um intervalo por texto de mesa, mas não valida o tipo de chamada, a existência da mesa ou a ativação do estabelecimento (`0004_waiter_calls.sql:60`). Alterar o texto da mesa permite escapar daquele intervalo. O SQL também não serializa duas chamadas simultâneas da mesma mesa.

Adicionar validação no banco e limites de requisição em uma camada de servidor. Para contatos públicos, considerar proteção contra automação. Para chamadas, validar os tipos permitidos e o contexto da mesa. Confirmar também os privilégios de INSERT direto na tabela de chamadas.

### Rotina diária não comprova atividade no Supabase

O workflow `.github/workflows/keep-supabase-alive.yml:22` usa curl para acessar `/t/tag-001`. A rota tem `ssr: false` e só consulta o banco dentro de `useEffect` (`src/routes/t.$tag.tsx:26` e `:46`). Como curl não executa JavaScript, o retorno HTTP 200 não comprova consulta ao banco. Os três últimos runs consultados estavam verdes.

Além disso, respostas inesperadas geram apenas um aviso no log. Substituir essa rotina por uma verificação que consulte o banco de fato e falhe quando houver indisponibilidade. Ela serve para diagnóstico e atividade; não deve ser apresentada como garantia contra pausa no plano gratuito. A documentação do Supabase relaciona a pausa à baixa atividade de banco ao longo da semana e informa que planos pagos não sofrem pausa por inatividade.

Referência: [pausa de projetos no Supabase](https://supabase.com/docs/guides/platform/free-project-pausing). O aviso específico recebido por e-mail ainda depende do conteúdo da mensagem para ter seu motivo confirmado.

## Erros de funcionamento e dados

### Botão de equipe pode ficar bloqueado após resposta de intervalo

Em `src/components/WaiterButton.tsx:44`, a resposta “Aguarde” ativa `cooldown` e sai da função. O temporizador que desativa o bloqueio está somente no caminho de sucesso, em `:63`. Uma página recém-aberta que receba esse erro pode manter o botão bloqueado até recarregar, mesmo depois dos dois minutos.

Centralizar o início e o término do intervalo nos dois caminhos, com limpeza do temporizador ao desmontar o componente. Cobrir o cenário em que a primeira chamada da página recebe o erro de intervalo.

### Tag com link externo depende de estabelecimento vinculado

O painel permite combinar “Sem vínculo” com “Link externo”. A RPC `resolve_tag`, porém, faz um INNER JOIN com tenants (`drizzle/migrations/0009_public_surface.sql:69`). Uma tag sem tenant não retorna nenhuma linha, mesmo tendo um link externo válido. O cliente ainda exige `active` antes de verificar o link.

Definir a regra de negócio da tag externa e ajustar a RPC para suportá-la. Validar o destino para permitir somente esquemas HTTP ou HTTPS. Cobrir tags sem vínculo, tenants inativos, tags inativas e links externos.

### Falha de banco aparece como estabelecimento inexistente

Em `src/routes/c.$slug.tsx:101`, a consulta do estabelecimento descarta o campo `error`. Sem dados, o fluxo retorna a mensagem de estabelecimento não encontrado. As consultas de categorias e produtos também descartam os erros e substituem os resultados por listas vazias.

Uma falha temporária do Supabase, uma migration ausente ou uma regra de acesso incorreta pode parecer um cadastro inexistente ou um cardápio vazio. Tratar separadamente indisponibilidade, ausência real e cardápio sem produtos, com opção de tentar novamente.

### Exportação de contatos contém no máximo 50 registros

`src/components/MenuGateAdminCard.tsx:24` busca os 50 contatos mais recentes. A exportação em `:45` usa exatamente essa lista, e a tela mostra apenas dez. Depois de 50 contatos, o CSV deixa de incluir os mais antigos sem informar esse recorte.

Separar a consulta de listagem da exportação. Exportar com paginação ou apresentar claramente o intervalo e a quantidade incluída.

### Telemetria repete tentativas sem limite e depende do armazenamento da aba

`src/lib/telemetry.ts:137` recoloca o lote na fila a cada erro. As tentativas continuam pelo temporizador de quatro segundos e pelo retry de três segundos, sem teto de fila, contagem de tentativas ou descarte por idade. Uma indisponibilidade prolongada pode acumular eventos e aumentar o trabalho quando a conexão voltar.

Os acessos a sessionStorage em `:61` e `:85` também não têm fallback. Se o navegador bloquear o armazenamento, a inicialização da telemetria pode lançar uma exceção no fluxo do cliente. Usar um identificador em memória como alternativa, limite de fila e repetição com espera progressiva. Definir também retenção dos eventos no banco, pois não há rotina de expurgo nas migrations revisadas.

## Qualidade e manutenção

### TypeScript falha apesar do build passar

Foram encontrados 15 erros: três em `ProductGalleryEditor.tsx` e doze em testes. No editor, há passagem de callback opcional como undefined e uso de `cropFiles[0]` em callbacks sem comprovar sua presença. Os testes têm acessos incompatíveis com as opções estritas de tipos, um mock de recorte incompleto e um objeto de produto incompleto.

O build Vite transpila o código, por isso seu sucesso não substitui a checagem de tipos. Corrigir os tipos preservando as opções estritas e executar typecheck, testes e build em um workflow de integração contínua. O único workflow versionado atualmente é o de atividade do Supabase.

### Lint acusa formatação em vez de defeitos funcionais

A análise de `src` retornou 213 erros, todos da regra Prettier, e nove avisos de Fast Refresh. Esses números não representam 213 bugs de uso. O comando geral do projeto também precisa excluir corretamente saídas de build e cópias locais para evitar examinar artefatos como fonte.

Padronizar a formatação em uma mudança própria e limitar o lint aos arquivos pertinentes, mantendo correções de comportamento separadas para facilitar revisão.

### Auditoria aponta versões com avisos de segurança

O npm apontou `vite` 8.1.5 e `zod` 3.25.76 como pacotes com classificação alta. Vite está fixado no package.json; a atualização de Zod sugerida pelo npm muda a versão principal. As atualizações precisam de testes de compatibilidade com o preset Lovable e com TanStack.

Parte dos avisos de Vite trata do servidor de desenvolvimento. A classificação de um pacote não comprova exploração do site publicado. Não foi encontrado import direto de Zod no código src durante a revisão; ainda é necessário examinar os usos pelas dependências antes de decidir entre atualizar ou remover a dependência direta.

Evidências locais: `.diagnostics/npm-audit.json` e `.diagnostics/eslint-source.json`. [Advisory de Vite sobre middleware de desenvolvimento](https://github.com/vitejs/vite/security/advisories/GHSA-9jrq-w75r-8gcw).

### Documentação explica RLS de forma incorreta

`docs/SUPABASE.md:332` afirma que RLS ativo com zero policies deixa a tabela liberada. O PostgreSQL usa negação por padrão para papéis sujeitos a RLS quando não existe policy aplicável. Donos da tabela e papéis que ignoram RLS são exceções relevantes. O mesmo erro está no comentário de `supabase/hardening.sql:7`.

Corrigir essa explicação antes de reutilizá-la em futuras migrations. Isso não invalida a utilidade de policies explícitas nem a revisão de privilégios, mas a justificativa atual está errada. Referência: [documentação de políticas de segurança do PostgreSQL](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).

## Sugestões de produto e experiência

| Sugestão | Motivo |
| --- | --- |
| Exibir parte da demonstração mais cedo no celular | Na tela de 390 px, o celular demonstrativo começa próximo ao fim da primeira tela. Aproximá-lo do título deixa o diferencial visual mais evidente. |
| Avaliar captação de contato depois de mostrar alguns pratos | No Peli's Noosa, a coleta está ativa e impede explorar antes de fornecer nome e WhatsApp. Oferecer um benefício e permitir ver uma amostra pode reduzir abandono. |
| Adicionar recuperação de senha | A tela de login oferece entrada e cadastro, mas não há fluxo de recuperação no código. |
| Reduzir peso dos vídeos | Uma das mídias públicas tem aproximadamente 11,6 MB. A vitrine da landing usa preload auto nos vídeos; posters, compressão e carregamento conforme visibilidade podem reduzir o consumo de rede. |
| Criar uma verificação de prontidão do estabelecimento | Sinalizar ausência de produtos, categorias, identidade visual ou tags antes de ativar o cardápio evita publicar uma experiência incompleta. |
| Melhorar o indicador de gesto | Usar um dedo apontando e uma legenda curta, como “Deslize para explorar”, pode tornar a orientação mais clara que o ícone atual de mão aberta. Preservar uma versão estática para movimento reduzido. |
| Atualizar links antigos e guias de deploy | O GitHub ainda divulga um endereço antigo, enquanto a documentação e o site ativo usam bupin-app. O guia de deploy também contém instruções antigas de reescrita de histórico que conflitam com a preservação do Lovable. |

## Ordem sugerida para as próximas correções

1. Conferir e restringir no banco os campos administrativos e a criação de mídia publicada.
2. Fazer a verificação do Supabase consultar o banco de verdade e emitir falhas úteis.
3. Corrigir o intervalo da chamada de equipe, as tags externas e o tratamento de erros do cardápio.
4. Completar a exportação dos contatos, os limites de entrada e a retenção de telemetria.
5. Corrigir tipos, revisar dependências e adicionar verificações automáticas a cada alteração.
6. Ajustar a demonstração móvel, o peso das mídias e o momento da captação de contato.
