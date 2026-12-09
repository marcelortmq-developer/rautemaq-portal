# Rautemaq — Portal técnico

Website para consulta de soluções, anotações privadas, versões e arquivos de instalação.

## Executar

Requer Node.js 22 ou superior.

1. Em um banco novo, execute `supabase/schema.sql` e depois `supabase/account-email.sql`, uma vez e nessa ordem. Em instalações existentes, aplique somente a migração incremental de e-mail se ela ainda não tiver sido aplicada.
2. Copie `.env.example` para `.env` e configure as credenciais somente no servidor.
3. Execute `npm run dev` e abra http://localhost:3000.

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

**Configurar o remetente:** verifique um domínio de envio no [Resend](https://resend.com/domains). Na [Vercel, variáveis do projeto](https://vercel.com/marcelodeveloper1/rautemaq-portal/settings/environment-variables), ambiente **Production**, configure `RESEND_API_KEY` com uma chave de envio e `RAUTEFAQ_EMAIL_FROM` com um endereço desse domínio (somente o endereço). Faça um novo deploy. `RAUTEFAQ_PUBLIC_ORIGIN` é opcional e por padrão usa `https://rautemaq.vercel.app`; nunca use o domínio de uma requisição recebida para montar links.

Enquanto o remetente não estiver configurado, o portal pede o endereço no próximo login e o guarda como **pendente**. Contas existentes continuam após essa etapa; convites podem ser cadastrados, mas não ativados, e a recuperação por e-mail permanece indisponível. Depois de configurar o envio, use **Reenviar convite** para convites pendentes. Não publique chaves ou links de recuperação em logs ou no repositório.
