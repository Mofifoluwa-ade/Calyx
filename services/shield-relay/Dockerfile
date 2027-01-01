FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shield-sdk/package.json packages/shield-sdk/
COPY services/shield-relay/package.json services/shield-relay/
RUN npm ci --ignore-scripts --workspace=@usecalyx/shield-sdk --workspace=@calyx/shield-relay
COPY packages/shield-sdk/src packages/shield-sdk/src
COPY packages/shield-sdk/tsconfig.json packages/shield-sdk/
COPY services/shield-relay/src services/shield-relay/src
COPY services/shield-relay/tsconfig.json services/shield-relay/
RUN npm run build --workspace=@usecalyx/shield-sdk --workspace=@calyx/shield-relay

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/packages/shield-sdk packages/shield-sdk
COPY --from=build /app/services/shield-relay services/shield-relay
USER node
ENTRYPOINT ["node","services/shield-relay/dist/cli.js"]
