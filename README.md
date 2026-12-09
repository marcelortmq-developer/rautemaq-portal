# Rautemaq — Portal técnico

Website para consulta de soluções, anotações privadas, versões e arquivos de instalação.

## Executar

Requer Node.js 22 ou superior.

1. Em um banco novo, execute `supabase/schema.sql` e depois `supabase/account-email.sql`, uma vez e nessa ordem. Em instalações existentes, aplique somente a migração incremental de e-mail se ela ainda não tiver sido aplicada.
2. Copie `.env.example` para `.env` e configure as credenciais somente no servidor.
3. Execute `npm ci` e depois `npm run dev`. Abra http://localhost:3000.

As contas devem ser provisionadas pelo responsável pela implantação. Nenhuma senha ou credencial de produção está incluída neste repositório.

## Publicar

Importe este repositório na Vercel, use Framework Preset **Other**, comando `npm run build` e saída `dist`. Configure as variáveis de ambiente no painel da Vercel. O endpoint `api/portal.js` precisa do runtime Node.js.

## Verificar

```bash
npm test
npm run build
```

A prévia visual disponível na tela inicial contém apenas exemplos. Para utilizar os dados reais, é necessário configurar o backend.

## Sessões em computadores compartilhados

No perfil, **Sair** encerra apenas a sessão deste navegador. **Sair de todos os dispositivos**
pede confirmação e encerra também as outras sessões da mesma conta. O backend valida o cookie
antes de cada operação protegida, inclusive downloads. As abas visíveis conferem a sessão a cada
45 segundos. Ao voltar de outra aba com a sessão confirmada recentemente, a conferência acontece
em segundo plano, sem interromper a leitura ou a edição. Se a última confirmação tem 45 segundos
ou mais, ao restaurar a página pelo histórico ou ao recuperar a conexão, o conteúdo fica protegido
até a resposta do servidor. Se a verificação falhar ou demorar mais de 18 segundos, é possível
tentar novamente sem recarregar a página.

Não é necessária uma migração. Em um único UPDATE, o servidor remove o vínculo
(`portal_sessions.user_id`) das sessões ativas da conta autenticada. Uma linha sem usuário
nunca concede acesso: o hash só permite reconhecer o motivo da saída até o vencimento original.
Um novo login cria outra sessão. A saída comum continua excluindo apenas o hash do cookie atual.

## Senha e e-mail da conta

O login continua usando o nome de usuário. Em **Perfil → Alterar minha senha**, o titular informa a senha atual e escolhe a nova. Os administradores editam o nome e o login; não podem definir a senha nem trocar o e-mail de outra conta. A troca e a recuperação de senha encerram as sessões daquele usuário.

Em **Usuários → Novo usuário**, o administrador informa nome, login e e-mail. O titular recebe um convite válido por 24 horas e define a primeira senha. Em **Editar → Reenviar convite** é possível reenviar ao mesmo endereço. Uma conta convidada não pode entrar antes de ser ativada.

No próximo login, contas anteriores informam seu e-mail e a senha atual. Só um endereço confirmado pode recuperar senha em **Esqueci minha senha**. Os links de vínculo e recuperação valem 30 minutos e são de uso único. Abrir o link não efetua a operação por si só: o titular precisa confirmar ou escolher uma senha.

### Enviar com Gmail, sem comprar domínio

**Sem senha de app (recomendado):** siga o [guia de autorização do Gmail](docs/gmail-oauth.md). Só o dono da conta remetente autoriza o envio. O portal usa a API do Gmail com a permissão `gmail.send`; os técnicos não precisam ter Gmail nem entrar com o Google. A opção não exige mudanças no banco.

**Alternativa se a sua conta já permite senhas de app:** deixe vazias as três variáveis `RAUTEFAQ_GOOGLE_*` e siga os passos abaixo.

1. Use uma conta `@gmail.com` dedicada ao projeto. Ative a [verificação em duas etapas](https://myaccount.google.com/signinoptions/two-step-verification) e gere uma [senha de app](https://myaccount.google.com/apppasswords) chamada **Rautefaq**. [Ajuda do Google](https://support.google.com/accounts/answer/185833?hl=pt-BR).
2. Nas [variáveis do projeto na Vercel](https://vercel.com/marcelodeveloper1/rautemaq-portal/settings/environment-variables), selecione **Production**. Salve `RAUTEFAQ_GMAIL_USER` com o endereço completo e `RAUTEFAQ_GMAIL_APP_PASSWORD` como segredo, com a senha de app de 16 caracteres. Não use a senha normal da conta. Não é preciso configurar o Resend, comprar um domínio ou mudar o endereço do portal.
3. Em **Deployments**, faça **Redeploy** da versão atual de produção. Para conferir a entrega, entre na sua conta do portal e vincule um e-mail ao qual você tenha acesso. Abra o link recebido; depois, já com esse e-mail confirmado, você poderá testar **Esqueci minha senha**.

O Gmail envia os convites, confirmações e recuperações, sujeito aos [limites de envio do Google](https://support.google.com/mail/answer/22839?hl=pt-BR). Os técnicos podem receber em qualquer provedor. Configurar apenas uma das variáveis do Gmail mantém o envio pendente; o portal nunca tenta outro provedor em caso de falha. Se a senha principal do Gmail mudar, gere uma nova senha de app, substitua o segredo na Vercel e faça outro deploy.

**Alternativa com Resend:** deixe as variáveis de Gmail e OAuth vazias, verifique um domínio no [Resend](https://resend.com/domains) e configure `RESEND_API_KEY` e `RAUTEFAQ_EMAIL_FROM` na Vercel. Faça um novo deploy. Em todos os casos, `RAUTEFAQ_PUBLIC_ORIGIN` é opcional e por padrão usa `https://rautemaq.vercel.app`; nunca use o domínio de uma requisição recebida para montar links.

Enquanto o remetente não estiver configurado, o portal pede o endereço no próximo login e o guarda como **pendente**. Contas existentes continuam após essa etapa; convites podem ser cadastrados, mas não ativados, e a recuperação por e-mail permanece indisponível. Depois de configurar o envio, use **Reenviar convite** para convites pendentes. Não publique chaves ou links de recuperação em logs ou no repositório.
