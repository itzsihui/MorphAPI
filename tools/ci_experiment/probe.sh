#!/bin/bash
# probe.sh <id> <subdir> <projectRoot> <corpus.json> <out.json> : project's own entry point on the inputs, as miner, no network
id=$1; sub=$2; R=$3; CORP=$4; OUTJ=$5; P=$R/$sub
cp /srv/post/ci/probes/$id.mts $P/__probe.mts; T=$(dirname $OUTJ); mkdir -p $T; rm -f $OUTJ; chown -R miner $R $T
timeout -k 20 900 /usr/sbin/runuser -u miner -- env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/miner CORPUS=$CORP OUT=$OUTJ bash -c "cd $P && /opt/tools/node_modules/.bin/tsx __probe.mts" > ${OUTJ%.json}.log 2>&1
rm -f $P/__probe.mts; [ -s $OUTJ ] && echo ok || echo failed
