import 'dotenv/config';

import express from 'express';

import { apiRouter } from './routes/index.js';

const app = express();
const port = Number(process.env.PORT ?? 3000);

app.use(express.json());

app.use('/api', apiRouter);

const server = app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
