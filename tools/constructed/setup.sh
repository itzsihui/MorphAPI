#!/bin/bash
# setup.sh <id> <srcdir> <pm>  -> /srv/cases/c/<id>/repo with deps installed (root, --ignore-scripts)
id=$1; src=$2; pm=$3; D=/srv/cases/c/$id; rm -rf $D; mkdir -p $D; cp -a /srv/cases/src/$src $D/repo; rm -rf $D/repo/.git
cd $D/repo; grep -rlE "registry.npmmirror.com|registry.npm.taobao.org" --include=package-lock.json --include=pnpm-lock.yaml --include=yarn.lock . 2>/dev/null | grep -v node_modules | xargs -r sed -i -e "s#https://registry.npmmirror.com#https://registry.npmjs.org#g" -e "s#https://registry.npm.taobao.org#https://registry.npmjs.org#g"; export PATH=/opt/node22/bin:/usr/bin:/bin CI=true
case $pm in
  npm) timeout -k 30 1200 npm ci --ignore-scripts --no-audit --no-fund --loglevel=error > $D/install.log 2>&1 || timeout -k 30 1200 npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps --loglevel=error >> $D/install.log 2>&1;;
  pnpm*) v=${pm#pnpm}; timeout -k 30 1200 npx -y pnpm@${v:-10} install --frozen-lockfile --ignore-scripts > $D/install.log 2>&1 || timeout -k 30 1200 npx -y pnpm@${v:-10} install --ignore-scripts >> $D/install.log 2>&1;;
  yarn) timeout -k 30 1500 bash -c 'corepack enable >/dev/null 2>&1; YARN_ENABLE_SCRIPTS=0 yarn install --immutable' > $D/install.log 2>&1 || timeout -k 30 1500 bash -c 'YARN_ENABLE_SCRIPTS=0 yarn install' >> $D/install.log 2>&1;;
  bun) timeout -k 30 1500 bash -c 'npx -y bun@1.4.4 install --frozen-lockfile --ignore-scripts || npx -y bun@1.4.4 install --ignore-scripts' > $D/install.log 2>&1;;
esac
git init -q && git add -A >/dev/null 2>&1 && git -c user.email=case@local -c user.name=case commit -qm "case start" >/dev/null 2>&1
echo "exit=$?" >> $D/install.log; tail -2 $D/install.log
