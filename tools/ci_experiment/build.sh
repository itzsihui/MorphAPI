#!/bin/bash
# build.sh <id> <subdir> : /srv/review/c/<id>/old (markdown-it 14, installed) and .../new (git: base + bump to 15.0.3, installed)
id=$1; sub=$2; S=/srv/post/green/markdown-it__$id; C=/srv/review/c/$id; rm -rf $C; mkdir -p $C
export PATH=/opt/node22/bin:/usr/bin:/bin CI=true
cp -a $S $C/new; rm -rf $C/new/.git; cd $C/new/$sub
grep -rl "registry.npmmirror.com" --include=package-lock.json . 2>/dev/null | xargs -r sed -i "s#https://registry.npmmirror.com#https://registry.npmjs.org#g"
npm ci --ignore-scripts --no-audit --no-fund > $C/install.log 2>&1 || npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps >> $C/install.log 2>&1
v=$(node -p "require('./node_modules/markdown-it/package.json').version"); case $v in 14.*) ;; *) npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps markdown-it@14.3.3 >> $C/install.log 2>&1;; esac
v=$(node -p "require('./node_modules/markdown-it/package.json').version")
cd $C/new; grep -qx 'node_modules' .gitignore 2>/dev/null || echo 'node_modules' >> .gitignore
git init -q && git add -A && git -c user.email=dev@example.com -c user.name=dev commit -qm "base" && git branch -m main
cp -a $C/new $C/old    # old = markdown-it 14 installed (baseline for checks; never given to agents)
cd $C/new/$sub && npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps markdown-it@15.0.3 >> $C/install.log 2>&1
cd $C/new && git add -A && git -c user.email=49699333+dependabot[bot]@users.noreply.github.com -c user.name="dependabot[bot]" commit -qm "chore(deps): bump markdown-it from $v to 15.0.3

Bumps [markdown-it](https://github.com/markdown-it/markdown-it) from $v to 15.0.3."
echo "$id old=$v new=$(cd $C/new/$sub && node -p "require('./node_modules/markdown-it/package.json').version") commits=$(git -C $C/new log --oneline | wc -l) diff=$(git -C $C/new show --stat --format= | tail -1)"
