#!/bin/bash
# ci_one.sh <id> <subdir> <probe.mts>   : old (lockfile, markdown-it 14) vs new (15.0.3) outputs of the project's entry
id=$1; sub=$2; probe=$3; W=/srv/post/ci/w/$id; S=/srv/post/green/markdown-it__$id; rm -rf $W; mkdir -p $W; cp -a $S $W/repo; rm -rf $W/repo/.git
P=$W/repo/$sub; cd $P; export PATH=/opt/node22/bin:/usr/bin:/bin CI=true
grep -rl "registry.npmmirror.com" --include=package-lock.json --include=pnpm-lock.yaml . 2>/dev/null | xargs -r sed -i "s#https://registry.npmmirror.com#https://registry.npmjs.org#g"
if [ -f pnpm-lock.yaml ]; then pm=pnpm; I="npx -y pnpm@10 install --frozen-lockfile --ignore-scripts"; U="npx -y pnpm@10 add markdown-it@15.0.3 --ignore-scripts";
elif [ -f yarn.lock ]; then pm=yarn; I="npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps"; U="npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps markdown-it@15.0.3";
elif [ -f bun.lock ] || [ -f bun.lockb ]; then pm=bun; I="npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps"; U="npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps markdown-it@15.0.3";
else pm=npm; I="npm ci --ignore-scripts --no-audit --no-fund"; U="npm install --ignore-scripts --no-audit --no-fund markdown-it@15.0.3"; fi
timeout -k 30 1200 $I > $W/install.log 2>&1 || timeout -k 30 1200 npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps > $W/install.log 2>&1
vo=$(node -p "require('./node_modules/markdown-it/package.json').version" 2>/dev/null)
run() { cp $probe $P/__probe.mts; chown -R miner $W; timeout -k 20 600 /usr/sbin/runuser -u miner -- env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/miner CORPUS=/srv/post/ci/corpus.json OUT=$W/$1.json bash -c "cd $P && /opt/tools/node_modules/.bin/tsx __probe.mts" > $W/$1.log 2>&1; chown -R root $W; rm -f $P/__probe.mts; }
run old
timeout -k 30 900 $U > $W/upgrade.log 2>&1; vn=$(node -p "require('./node_modules/markdown-it/package.json').version" 2>/dev/null)
run new
python3 - $W $id "$pm" "$vo" "$vn" <<'PY'
import json,sys,os
W,id,pm,vo,vn=sys.argv[1:]
def ld(p):
  try: return json.load(open(p))
  except Exception: return None
o,n=ld(W+'/old.json'),ld(W+'/new.json')
if o is None or n is None: print(f"{id:32} pm={pm} {vo}->{vn} PROBE-FAILED old={o is not None} new={n is not None}"); sys.exit()
d=[k for k in o if o[k]!=n.get(k)]
json.dump({'pm':pm,'old':vo,'new':vn,'inputs':len(o),'diffs':d},open(W+'/diff.json','w'))
print(f"{id:32} pm={pm} {vo}->{vn} inputs={len(o)} differ={len(d)}")
PY
chmod 711 /srv/post /srv/post/ci; rm -rf $W/repo/node_modules $W/repo/$sub/node_modules
