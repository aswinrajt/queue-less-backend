# QueueLess API

Initialized Node.js backend. Folder structure only — no endpoints yet.

```
src/
  index.ts                 # server entry
  app.ts                   # Express app + mounted routers
  config/env.ts
  db/prisma.ts
  middleware/
  modules/
    auth/
    business/
    queues/
    tickets/
    public/
    customers/
    staff/
    notifications/
    analytics/
```

```bash
cd queue-less-api
npm run dev
```

Runs at [http://localhost:4000](http://localhost:4000). `GET /health` is the only live route.
