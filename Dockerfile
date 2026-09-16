FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN pnpm install

COPY . .

EXPOSE 3001

CMD ["node", "server.js"]