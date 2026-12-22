FROM node:22-alpine AS binary
WORKDIR /build
ARG TARGETARCH
RUN set -eu; \
    case "$TARGETARCH" in \
      amd64) arch=x64; cpu=x86_64; checksum=2e863156ed35ecc5253b1e2f907a9143077b9f7cb51942070c61996471ff6e04; integrity='fswvyGprAPCMiOEue/7MKMk7pCjh9kZIJfJX5i9atmfnmGYbYCcUhZsEH9LEP0+0t5xyPqDbfNXY7NSxIVuXxA==' ;; \
      arm64) arch=arm64; cpu=aarch64; checksum=cb5e8cb8a333a408ce6adbe0d4fad1845c69772c2216af7c1f88c98a11460dc6; integrity='qiYDxkkEFnXG7joadJW6Q+XcgyDXCpGdpa9nk/c+i0gEomur1j7bHvx12NfWWCF/y8Tqri6ay+FLuC2MjdehtA==' ;; \
      *) echo 'Processeur non pris en charge' >&2; exit 1 ;; \
    esac; \
    node -e 'const fs=require("node:fs"), c=require("node:crypto"); fetch("https://registry.npmjs.org/@openai/codex/-/codex-0.146.0-linux-"+process.argv[1]+".tgz").then(async r=>{if(!r.ok)throw Error(String(r.status));const data=Buffer.from(await r.arrayBuffer());if(c.createHash("sha512").update(data).digest("base64")!==process.argv[2])throw Error("Archive Codex inattendue");fs.writeFileSync("cli.tgz",data)})' "$arch" "$integrity"; \
    tar -xzOf cli.tgz "package/vendor/$cpu-unknown-linux-musl/bin/codex" > codex; \
    echo "$checksum  codex" | sha256sum -c -; chmod 755 codex; rm cli.tgz

FROM node:22-alpine
WORKDIR /srv/atelier
COPY --from=binary /build/codex /usr/local/bin/codex
COPY --chmod=0444 consigne.md schema.json generation.mjs serveur.mjs ./
USER 1001:1001
CMD ["node","serveur.mjs"]
