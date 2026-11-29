# Correções da auditoria — 29/11/2026

Continuação de [AUDITORIA-2026-11-27.md](AUDITORIA-2026-11-27.md). O relatório anterior descreve o estado observado naquela data.

## Banco aplicado

Script versionado: `supabase/audit-hardening.sql`, aplicado pelo SQL Editor ao projeto em produção. Executar por último ao reconstruir o banco com os scripts antigos. Não altera os cadastros nem as fotos do cardápio.

- Donos continuam editando seu estabelecimento, mas plano, ativação, proprietário, identificador e data de criação ficam reservados à administração.
- Produtos passam por moderação tanto na criação quanto na atualização; mídias pendentes não podem ser publicadas diretamente pelo dono.
- Chamadas de equipe verificam estabelecimento ativo, tipo permitido e mesa cadastrada quando informada. Um lock por estabelecimento/mesa impede chamadas simultâneas de contornarem o intervalo de dois minutos. Acesso sem mesa continua funcionando com intervalo compartilhado no estabelecimento.
- Tags externas sem estabelecimento vinculado são resolvidas. Tags inativas, estabelecimentos inativos e esquemas de URL diferentes de HTTP/HTTPS são bloqueados.
- Entradas públicas recebem validação e limites transacionais em contadores do schema privado `bupin_private`. O cliente não lê nem altera os contadores.

| Entrada | Limite |
| --- | --- |
| Lead da landing | 5 por email/hora; 100 no total/hora |
| Contato do cardápio | 5 por telefone/estabelecimento/hora; 1.000 por estabelecimento/hora |
| Telemetria | 120 por sessão/estabelecimento/minuto; 10.000 por estabelecimento/minuto; metadados até 4 KiB |
| Equipe | Uma chamada por mesa a cada dois minutos; teto de 120 por estabelecimento/minuto |

Esses limites protegem a gravação mesmo em chamadas diretas à API. Não substituem proteção contra automação na borda: identidade de sessão, email e telefone podem ser trocados por um robô; os limites globais evitam crescimento ilimitado, mas podem ser esgotados por abuso. CAPTCHA ou limitação por IP na borda permanece como melhoria adicional.

`supabase/audit-hardening-tests.sql` simula dono, outro dono e visitante com dados fictícios dentro de transação revertida. Verifica edição normal, campos administrativos, isolamento, moderação, tags, limite técnico, chamadas, formulários e telemetria. Passou antes da aplicação e novamente depois, sem deixar cadastros de teste.

## Aplicativo e operação

- Cooldown de equipe agora expira também após resposta de intervalo na primeira chamada, limpa o timer ao desmontar e libera envio após exceção de rede.
- Falha ao consultar restaurante, categorias ou produtos exibe mensagem de indisponibilidade e opção de tentar novamente.
- Exportação de contatos consulta todas as páginas em lotes de 500, com ordenação estável e indicação da quantidade exportada.
- Telemetria tem fallback de sessão em memória, fila de até 200 eventos, lotes de até 50, uma requisição por vez, até cinco tentativas e validade de cinco minutos.
- Monitor diário consulta diretamente a view pública no Supabase, verifica HTTP e conteúdo e falha em erros. Não promete impedir pausa do plano gratuito.
- CI verifica tipos, lint, testes e build em pushes e pull requests.
- Vite atualizado para 8.4.0 e Zod para 4.6.7; lockfile atualizado. Os quatro alertas moderados que ainda restavam no Drizzle/esbuild também foram resolvidos: um override restrito a `@esbuild-kit/core-utils` usa esbuild 0.25.12, versão já usada pelo próprio Drizzle Kit. `npm audit` completo retorna zero vulnerabilidades. O CI passa a verificar também vulnerabilidades moderadas ou mais graves.
- Corrigida a documentação de RLS e removidas instruções de reescrita de histórico publicado nos guias de deploy.

## Validação

- 93 testes em 27 arquivos passaram.
- TypeScript passou sem erros.
- Lint sem erros; nove avisos preexistentes de Fast Refresh.
- Build para Vercel passou.
- Consulta de disponibilidade real do Supabase passou.
- Após corrigir o esbuild: transformações TypeScript síncrona e assíncrona e geração de migração Drizzle com schema fictício passaram. O teste foi feito em `tmp`, sem conexão nem alteração no banco.
- Health Advisor sem erros ou avisos.

O Security Advisor ainda sinaliza as três views públicas por executarem com permissões do proprietário. Isso é intencional na arquitetura atual: elas expõem somente as colunas públicas de estabelecimentos ativos, sem liberar as tabelas privadas. Trocar apenas para `security_invoker` reproduziria a indisponibilidade corrigida na migration 0011. Há também avisos sobre RPCs públicas que exigem revisão individual; não foram desativadas indiscriminadamente.

## Melhorias que continuam separadas

- Definir prazo de retenção antes de apagar telemetria histórica. Nenhum evento histórico foi apagado.
- Adicionar CAPTCHA/limitação na borda se houver abuso dos formulários.
- Recuperação de senha, compressão/carregamento dos vídeos, posição da demonstração móvel, captação após uma amostra e checklist de prontidão são sugestões de produto que ainda não foram implementadas.
- O motivo exato do email original do Supabase não foi confirmado; o projeto está acessível e o monitor agora verifica o banco de fato.
