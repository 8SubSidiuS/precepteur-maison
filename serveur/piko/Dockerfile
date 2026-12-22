FROM node:22-alpine AS binary
WORKDIR /build
ARG TARGETARCH
RUN set -eu; \
    case "$TARGETARCH" in \
      amd64) arch=x64; cpu=x86_64; checksum=09896056e5ecc23fa753f5bc300cdde6bf0226f5d09aa2fe9f3e7271bfc72d5e; integrity='l6avzBA53njl5CfebGNa2PN/sYb7QrNMgb598P9SRgpGmemNGVrt3IeW8Ov4ZCsZdMzkoZvl897mBzR+RjzRmg==' ;; \
      arm64) arch=arm64; cpu=aarch64; checksum=84ca8a7c07da3efff57c517d4e7936b73c6297d6be744c2281acebcd48de82f8; integrity='UKpOueFYuSQzb9g004tLHgrGbTTBSQ9NVU5AOLxI+urQkaXayKKrEUj5SJtnmdmm8ADSboSICNIT3EUplwoXPA==' ;; \
      *) echo 'Processeur non pris en charge' >&2; exit 1 ;; \
    esac; \
    node -e 'const fs=require("node:fs"), c=require("node:crypto"); fetch("https://registry.npmjs.org/@openai/codex/-/codex-0.177.3-linux-"+process.argv[1]+".tgz").then(async r=>{if(!r.ok)throw Error(String(r.status));const data=Buffer.from(await r.arrayBuffer());if(c.createHash("sha512").update(data).digest("base64")!==process.argv[2])throw Error("Archive Codex inattendue");fs.writeFileSync("cli.tgz",data)})' "$arch" "$integrity"; \
    tar -xzOf cli.tgz "package/vendor/$cpu-unknown-linux-musl/bin/codex" > codex; \
    echo "$checksum  codex" | sha256sum -c -; chmod 755 codex; rm cli.tgz

FROM node:24-alpine
WORKDIR /srv/piko
COPY --from=binary /build/codex /usr/local/bin/codex
COPY --chmod=0444 generate.mjs correction.mjs server.mjs capacity.mjs queue.mjs warm.mjs scene.mjs ./
RUN mkdir /session && chown 984:979 /session && chmod 700 /session
USER 984:979
CMD ["node", "server.mjs"]
