FROM node:26-alpine3.24 AS builder

WORKDIR /app

# Alpine環境におけるpnpmのパスとCorepackダウンロードの準備
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

# Node 25以降で必須：Corepackを明示的にインストールして有効化
RUN npm install -g corepack@latest && corepack enable
COPY package*.json pnpm-lock.yaml ./

COPY package*.json ./
RUN pnpm install

COPY . .

# 2. 実行用の軽量ステージ（不要なツールやキャッシュを含めない）
FROM node:26-alpine3.24 AS runner

WORKDIR /app

# 本番実行に必要なファイルだけをbuilderステージからコピー
COPY --from=builder /app /app

EXPOSE 3001

CMD ["node", "server.js"]