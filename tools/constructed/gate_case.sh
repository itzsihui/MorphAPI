#!/bin/bash
# gate_case.sh <id> <wsRepo> <stateFile> : MorphAPI cross-version gate. Prints {"decision":"block","reason":...} on differences.
id=$1; WS=$2; ST=$3; G=/srv/agentcmp/gatetmp/$(basename $(dirname $WS)); rm -rf $G; mkdir -p $G; cp -a $WS $G/repo
r=$(/srv/cases/run_probe.sh $id $G/repo $G/out/new.json gaterunner)
python3 - "$id" "$G/out/new.json" "$ST" "$r" "$G/out/probe.log" <<'PY'
import json,sys,os
id,newp,st,r,log=sys.argv[1:]
base=json.load(open(f'/srv/cases/gate/baseline/{id}.json'))
s=json.load(open(st)) if os.path.exists(st) else {"checks":0,"blocks":0,"log":[]}
s["checks"]+=1
if r!="ok":
    tail=open(log).read()[-1500:] if os.path.exists(log) else ''
    diffs=None; msg="The behaviour check could not run the project's code with the new version:\n"+tail
else:
    new=json.load(open(newp)); diffs=[(k,base[k],new.get(k,'<missing>')) for k in base if new.get(k)!=base[k]]
    msg=None
s["log"].append({"r":r,"diffs":None if diffs is None else len(diffs)})
block = (r!="ok" or diffs) and s["blocks"]<5
if block:
    s["blocks"]+=1
    if msg is None:
        lines=[f"- input {json.dumps(k)[:200]}\n    before (old version): {json.dumps(o)[:300]}\n    now    (new version): {json.dumps(n)[:300]}" for k,o,n in diffs[:10]]
        msg=(f"Behaviour check (check {s['blocks']} of 5): the project's code gives different results with the new library version than the ORIGINAL code gave "
             f"with the old version, on the same inputs. {len(diffs)} input(s) differ:\n"+"\n".join(lines)+
             ("\n(%d more)"%(len(diffs)-10) if len(diffs)>10 else "")+"\nUnless a difference is required by the upgrade, make the project behave as before, then finish again.")
    print(json.dumps({"decision":"block","reason":msg}))
json.dump(s,open(st,'w'))
PY
rm -rf $G
