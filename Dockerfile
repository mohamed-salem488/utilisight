# Build the React client
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY client/package*.json client/
RUN cd client && npm ci
COPY client client
RUN cd client && npm run build

# Runtime: Express + PDF text (poppler) + OCR (tesseract)
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY lib lib
COPY public public
COPY sample sample
COPY --from=build /app/dist dist
ENV NODE_ENV=production DATA_DIR=/data
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 10000
CMD ["node", "server.js"]
