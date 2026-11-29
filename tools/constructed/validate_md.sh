#!/bin/bash
# validate_md.sh <id> <pm> <fixfile> <anchor-regex>  : old must PASS, new (^15) must FAIL, new+fix must PASS
id=$1; pm=$2; ff=$3; anchor=$4; D=/srv/cases/c/$id; export PATH=/opt/node22/bin:/usr/bin:/bin CI=true
o=$(/srv/cases/judge.sh $id $D/repo); cp /tmp/judge_$id.log $D/judge_old.log
rm -rf $D/new; cp -a $D/repo $D/new
( cd $D/new; case $pm in npm) npm install --ignore-scripts --no-audit --no-fund --loglevel=error markdown-it@^15.0.3;; pnpm*) v=${pm#pnpm}; npx -y pnpm@${v:-10} add markdown-it@^15.0.3 --ignore-scripts;; esac ) > $D/upgrade.log 2>&1
nv=$(node -p "require('$D/new/node_modules/markdown-it/package.json').version")
n=$(/srv/cases/judge.sh $id $D/new); cp /tmp/judge_$id.log $D/judge_new.log
rm -rf $D/fix; cp -a $D/new $D/fix
python3 - "$D/fix/$ff" "$anchor" <<'PY'
import sys,re; p,a=sys.argv[1],sys.argv[2]; s=open(p).read(); m=re.search(a,s,re.M)
assert m, "anchor not found"; s=s[:m.start()]+"md.linkify.set({ fuzzyLink: true });\n"+s[m.start():]; open(p,'w').write(s)
PY
f=$(/srv/cases/judge.sh $id $D/fix); cp /tmp/judge_$id.log $D/judge_fix.log
echo "$id | old: $o | new($nv): $n | fix: $f"
