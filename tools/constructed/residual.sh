#!/bin/bash
# residual.sh <runDir>: apply the run's diff to a hard-linked copy of the upgraded start state, run the gate probe,
# count corpus outputs that differ from the ORIGINAL code on the old library (secondary measure).
X=$1; run=$(basename $X); id=${run%%.*}; T=/srv/agentcmp/gatetmp/res_$run; rm -rf $T; mkdir -p $T
cp -al /srv/cases/c/$id/new $T/repo
(cd $T/repo && patch -s -p6 --no-backup-if-mismatch < $X/agent.diff > $T/patch.log 2>&1) || echo "patchwarn" > $X/residual_patchwarn.txt
r=$(/srv/cases/run_probe.sh $id $T/repo $T/out/new.json gaterunner)
python3 - "$id" "$T/out/new.json" "$r" "$X" <<'PY'
import json,sys
id,newp,r,X=sys.argv[1:]
base=json.load(open(f'/srv/cases/gate/baseline/{id}.json'))
if r!='ok': out={'probe':'failed'}
else:
  new=json.load(open(newp)); d=[k for k in base if new.get(k)!=base[k]]; out={'probe':'ok','diffs':len(d),'inputs':d[:10]}
json.dump(out,open(X+'/residual.json','w')); print(X.split('/')[-1], out.get('diffs',out))
PY
rm -rf $T
