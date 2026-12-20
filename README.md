# Agenda de Montagem (IguanaFix)

App web (instalável no celular) que mostra a agenda de cada montador e **avisa por notificação quando um trabalho sai da agenda**. Reagendamentos não geram aviso.

## Como funciona

```
API IguanaFix ──(n8n, a cada 2 min)──► /api/sync (Vercel) ──► Supabase
                                              │
                                              └──► notificação push no celular
```

- **n8n** busca a agenda com o token (o token fica só no n8n) e manda a resposta para `/api/sync`.
- **/api/sync** compara com o banco usando o `jobId`:
  - mesmo `jobId` com outra data ou período → **reagendado**, sem aviso
  - `jobId` sumiu e a data era **futura** → **removido**, com aviso
  - `jobId` sumiu e a data era hoje ou passada → **concluído**, sem aviso
  - mudou só o colaborador → apenas atualiza
- O dono do trabalho é a **conta** da IguanaFix (`rinaldo`, `lucas`), não o colaborador em que ele está registrado. Cada login está ligado a uma conta e só vê os trabalhos dela.
- A tela do dia mostra quantos trabalhos cada colaborador tem naquele dia (limite de 6).
- A **dificuldade** (Fácil, Fácil-médio, Médio, Difícil) é escolhida no app e nunca é sobrescrita pelo sync.

## Configuração (uma vez)

### 1. Supabase
1. Abra **SQL Editor → New query**, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
2. Em **Authentication → Users → Add user**, crie um usuário (e-mail e senha) para cada pessoa e marque **Auto Confirm User**.
3. Em **Authentication → Sign In / Providers**, desative **Allow new users to sign up**, para ninguém mais criar conta.
4. Ligue cada usuário à sua conta no SQL Editor:
   ```sql
   insert into perfis (user_id, nome, conta)
   select id, 'Rinaldo', 'rinaldo' from auth.users where email = 'EMAIL_DO_RINALDO';

   insert into perfis (user_id, nome, conta)
   select id, 'Lucas', 'lucas' from auth.users where email = 'EMAIL_DO_LUCAS';
   ```
5. Em **Project Settings → API Keys**, copie a chave `anon` / publishable e a `service_role` / secret.

### 2. Vercel
1. **Add New → Project** e importe o repositório `agendaiguanafix`.
2. Em **Environment Variables**, cadastre as variáveis do arquivo `.env.example` com os valores do `.env.local`.
3. Clique em **Deploy**.

### 3. n8n
1. Importe [`n8n/agenda-sincronizar.json`](n8n/agenda-sincronizar.json).
2. Nos nós **Enviar Rinaldo** e **Enviar Lucas**, troque `SEU-APP` pelo endereço da Vercel e `COLE_AQUI_O_SYNC_SECRET` pelo `SYNC_SECRET`.
3. Rode o workflow uma vez manualmente e confira se a quantidade de visitas no nó **Juntar páginas Rinaldo** bate com a agenda do app.
4. Ative o workflow.
5. **Conta do irmão (depois):** crie uma credencial *Header Auth* com o token dele, selecione-a no nó **Agenda Lucas** e reative os 3 nós do Lucas (botão direito → Activate).

### 4. No celular
- **iPhone:** abra o site no **Safari** → **Compartilhar** → **Adicionar à Tela de Início**. Abra pelo ícone, faça login e toque em **Ligar notificações**. Precisa do iOS 16.4 ou mais novo.
- **Android:** abra no **Chrome**, faça login e toque em **Ligar notificações**. Pelo menu ⋮ → **Instalar app** ele vira um ícone na tela inicial.

## Desenvolvimento
```bash
npm install
npm run dev      # http://localhost:3000
npm run icons    # gera os ícones novamente
```
