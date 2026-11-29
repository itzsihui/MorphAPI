#!/bin/bash
# run_probe.sh <id> <repoDir> <outJson> <user> : run the gate probe with the project's own runner, as <user>, no network
id=$1; R=$2; OUTJ=$3; U=$4; P=/srv/cases/gateprobe/$id
rel=$(cd $P && find . -name '*.gateprobe.test.*' | head -1 | sed 's|^\./||'); mkdir -p $R/$(dirname $rel); cp $P/$rel $R/$rel
fw=vitest; grep -q '// jest globals' $R/$rel && fw=jest
cdir=$R; [ -f $P/.cwd ] && cdir=$R/$(cat $P/.cwd); trel=$rel; [ -f $P/.cwd ] && trel=${rel#$(cat $P/.cwd)/}
if [ $fw = jest ]; then cmd="npx jest --ci $trel"; else cmd="npx vitest run $trel"; fi; [ -f $P/.cmd ] && cmd="$(cat $P/.cmd) $trel"
T=$(dirname $OUTJ); mkdir -p $T; rm -f $OUTJ; chown -R $U $R $T
timeout -k 20 600 /usr/sbin/runuser -u $U -- env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/$U CI=true GATE_OUT=$OUTJ bash -c "cd $cdir && $cmd" > $T/probe.log 2>&1
rm -f $R/$rel; [ -s $OUTJ ] && echo ok || echo "probe-failed"
