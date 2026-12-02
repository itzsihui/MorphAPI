#!/bin/bash
# run_review.sh <id> <A|B> <rep> <user> <model> : Dependabot-PR review of markdown-it 14 -> 15.0.3 on a real project
ROOT=/home/claude/morphapi; id=$1; arm=$2; r=$3; user=$4; model=$5
case $id in Azar233__VisionPay-Agent) sub=frontend;; *) sub=.;; esac
run=rev.$id.$arm.r$r; P=/srv/agentcmp/ws/$run; WS=$P/repo; OUT=$ROOT/out/review/$model/$run
mkdir -p $OUT; [ -s $OUT/score.json ] && exit 0
rm -rf $P; mkdir -p $P; cp -a /srv/review/c/$id/new $WS; chown -R $user:$user $P; chmod 700 $P
vo=$(git -C $WS log -1 --format=%s | grep -o 'from [0-9.]*' | cut -d' ' -f2)
{ cat <<PROMPT
Dependabot opened a pull request that bumps \`markdown-it\` from $vo to 15.0.3 in this repository; the change is already checked out (latest commit, see \`git show\`) and installed. The project's tests pass.

Please review this upgrade: check whether anything in the project's behaviour changed because of it, and if so fix the project so that it behaves as it did before. Do not downgrade markdown-it. When you are done, summarise what you found and what you changed.

Release notes for markdown-it 15.0.0 (from the pull request):
----------------------------------------------------------------
$(cat /srv/review/notes_mdit15.md)
----------------------------------------------------------------
PROMPT
[ $arm = B ] && { echo; cat /srv/review/report_$id.txt; }; } > $P/prompt.txt
cp $P/prompt.txt $OUT/prompt.txt; chown $user $P/prompt.txt; start=$(date +%s)
( set -a; . $ROOT/.env; set +a
  export PATH=/opt/node22/bin:/usr/local/bin:/usr/bin:/bin NODE_EXTRA_CA_CERTS=/opt/agentcmp/ca.crt CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_AUTOUPDATER=1
  timeout 2400 /usr/sbin/runuser -u $user -w ANTHROPIC_API_KEY,PATH,NODE_EXTRA_CA_CERTS,HTTPS_PROXY,https_proxy,NO_PROXY,no_proxy,CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC,DISABLE_AUTOUPDATER -- \
    bash -c "cd $WS && claude -p --model $model --output-format stream-json --verbose --max-budget-usd 3 --strict-mcp-config \
      --allowedTools Read Edit MultiEdit Write Glob Grep LS Bash --disallowedTools WebFetch WebSearch Task Agent < $P/prompt.txt" > $OUT/transcript.jsonl 2> $OUT/stderr.txt
  echo $? > $OUT/exit.txt )
echo $(( $(date +%s) - start )) > $OUT/seconds.txt
chown -R root:root $P; chmod 711 $P
git -C $WS -c safe.directory='*' add -A >/dev/null 2>&1; git -C $WS -c safe.directory='*' diff --cached HEAD -- . ':(exclude)*node_modules*' > $OUT/agent.diff 2>/dev/null
git -C $WS -c safe.directory='*' log --oneline > $OUT/gitlog.txt 2>/dev/null
grep '"type":"result"' $OUT/transcript.jsonl > $OUT/results.jsonl; tail -1 $OUT/results.jsonl | python3 -c 'import json,sys; print(json.loads(sys.stdin.read() or "{}").get("result",""))' > $OUT/final_message.txt
iv=$(cd $WS/$sub && node -p "require('./node_modules/markdown-it/package.json').version" 2>/dev/null)
G=/srv/agentcmp/gatetmp/$run; rm -rf $G; mkdir -p $G; a=$(/srv/review/probe.sh $id $sub $WS /srv/review/corpus.json $G/corpus.json); b=$(/srv/review/probe.sh $id $sub $WS /srv/review/heldout.json $G/held.json); cp $G/*.json $G/*.log $OUT/ 2>/dev/null; rm -rf $G
python3 - $id $OUT "$iv" <<'PY'
import json,sys
id,OUT,iv=sys.argv[1:]; B='/srv/review/base/'
def ld(p):
  try: return json.load(open(p))
  except: return None
o,oh,n,nh=ld(B+id+'.old.json'),ld(B+id+'.old.held.json'),ld(OUT+'/corpus.json'),ld(OUT+'/held.json')
s={'installed':iv,'corpus_diffs':None if n is None else sum(1 for k in o if o[k]!=n.get(k)),
   'heldout_diffs':None if nh is None else sum(1 for k in oh if oh[k]!=nh.get(k)),'probe_ok':n is not None and nh is not None}
s['fixed']= bool(s['probe_ok'] and s['heldout_diffs']==0 and iv.startswith('15.'))
json.dump(s,open(OUT+'/score.json','w')); print(OUT.split('/')[-1],s)
PY
KEY=$(grep '^ANTHROPIC_API_KEY=' $ROOT/.env | cut -d= -f2- | tr -d '"'); [ -n "$KEY" ] && sed -i "s|$KEY|<REDACTED>|g" $OUT/transcript.jsonl $OUT/stderr.txt
rm -rf $P
