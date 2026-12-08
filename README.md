# Rautemaq — Portal técnico

Website para consulta de soluções, anotações privadas, versões e arquivos de instalação.

## Executar

Requer Node.js 22 ou superior.

1. Prepare um projeto Supabase e execute `supabase/schema.sql` uma vez em um banco novo.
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
