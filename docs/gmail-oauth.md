# Autorizar o Rautefaq a enviar e-mails pelo Gmail

Use o Gmail dedicado ao portal. Mantenha a verificação em duas etapas ligada. Você fará uma autorização de **envio** uma única vez; os destinatários não precisam autorizar nada. O portal não solicita acesso à caixa de entrada. Não é preciso comprar domínio, cadastrar cartão ou ativar o plano **Scaled**. O envio continua sujeito aos limites da conta.

## 1. Criar o cliente no Google

1. Entre com o **Gmail remetente** e abra o [assistente do modo pessoal](https://console.developers.google.com/auth/overview/personal). Use um novo projeto pessoal dedicado: somente a conta que o criou poderá autorizar o remetente.
2. Selecione **Web application / Aplicativo da Web**. Em **Authorized redirect URIs / URIs de redirecionamento autorizados**, adicione exatamente `https://developers.google.com/oauthplayground` (sem barra no final). Esse endereço pertence ao próprio Google.
3. Conclua a criação e guarde o **Client ID** e o **Client secret** em local privado. No [painel da Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com), selecione **o mesmo projeto** e clique em **Enable / Ativar**, se necessário. Mantenha o nível gratuito **Standard**.

## 2. Autorizar apenas o envio

1. Abra o [OAuth 2.0 Playground do Google](https://developers.google.com/oauthplayground/) na mesma conta. Na engrenagem, marque **Use your own OAuth credentials**. Preencha **OAuth Client ID** e **OAuth Client secret** com os valores da etapa anterior. Deixe os endpoints padrão do Google, **Access type: Offline** e **Consent Screen**.
2. Em **Step 1**, use **Input your own scopes** e informe apenas `https://www.googleapis.com/auth/gmail.send`. Clique em **Authorize APIs**. Escolha o Gmail remetente e confirme a permissão de enviar e-mails. Se aparecer permissão para ler ou excluir mensagens, volte e confira o escopo.
3. Em **Step 2**, clique em **Exchange authorization code for tokens**. Guarde o valor do campo **Refresh token**. O campo **Access token** expira e não deve ser usado na configuração do portal. Não compartilhe códigos, capturas dessa tela, arquivos de credenciais ou tokens no chat ou no GitHub.

## 3. Ativar na Vercel

Em [Environment Variables do Rautefaq](https://vercel.com/marcelodeveloper1/rautemaq-portal/settings/environment-variables), selecione o ambiente **Production** e salve:

| Variável | Valor |
| --- | --- |
| `RAUTEFAQ_GMAIL_USER` | O endereço completo do Gmail que você autorizou |
| `RAUTEFAQ_GOOGLE_CLIENT_ID` | Client ID criado na etapa 1 |
| `RAUTEFAQ_GOOGLE_CLIENT_SECRET` | Client secret da etapa 1, como segredo |
| `RAUTEFAQ_GOOGLE_REFRESH_TOKEN` | Refresh token da etapa 2, como segredo |

Não é necessário preencher `RAUTEFAQ_GMAIL_APP_PASSWORD` nem configurar o Resend. Em **Deployments**, faça **Redeploy** da versão atual de produção. O portal envia convites, confirmações e recuperações pelo mesmo remetente. Uma configuração OAuth parcial ou um envio recusado não dispara tentativas por outro provedor.

**Conferir:** use o vínculo de e-mail na sua própria conta do portal e confirme o recebimento. Se o endereço já estiver confirmado, use **Esqueci minha senha** e confira se o e-mail chega. A senha só será alterada se você escolher uma nova e confirmar.

Se o Google mostrar **redirect_uri_mismatch**, confira o endereço exato da etapa 1 e se o Playground está usando seu próprio cliente. Se o acesso for revogado, repita a etapa 2, atualize o segredo na Vercel e faça um novo deploy. Você também pode [revogar essa autorização no Google](https://myaccount.google.com/connections) sem trocar sua senha.

Referências: [modo pessoal](https://support.google.com/cloud/answer/15544987), [permissões da Gmail API](https://developers.google.com/workspace/gmail/api/auth/scopes) e [nível gratuito da API](https://developers.google.com/workspace/gmail/api/guides/quotas).
