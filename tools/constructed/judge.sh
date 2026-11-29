#!/bin/bash
# judge.sh <id> <repoDir> -> prints PASS/FAIL; runs ONLY the hidden test, as user miner, without network
mkdir -p /srv/cases/logs; id=$1; R=$2; H=/srv/cases/hidden/$id
rel=$(cd $H && find . -name '*.hidden.test.*' | head -1 | sed 's|^\./||')
mkdir -p $R/$(dirname $rel); cp $H/$rel $R/$rel
fw=vitest; grep -q '// jest globals' $R/$rel && fw=jest
cdir=$R; [ -f $H/.cwd ] && cdir=$R/$(cat $H/.cwd)
chown -R miner $R
trel=$rel; [ -f $H/.cwd ] && trel=${rel#$(cat $H/.cwd)/}
if [ $fw = jest ]; then cmd="npx jest --ci $trel"; else cmd="npx vitest run $trel"; fi
[ -f $H/.cmd ] && cmd="$(cat $H/.cmd) $trel"
out=$(timeout -k 20 600 /usr/sbin/runuser -u miner -- env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/miner CI=true bash -c "cd $cdir && $cmd" 2>&1); rc=$?
chown -R root $R; rm -f $R/$rel
echo "$out" > /srv/cases/logs/judge_$id.log
[ $rc = 0 ] && echo PASS || echo "FAIL rc=$rc"
