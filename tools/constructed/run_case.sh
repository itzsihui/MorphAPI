#!/bin/bash
# run_case.sh <id> <agent|agent_gate> <rep> <user> <model>   (constructed post-cutoff cases)
ROOT=/home/claude/morphapi; id=$1; arm=$2; r=$3; user=$4; model=$5
run=$id.$arm.r$r; P=/srv/agentcmp/ws/$run; WS=$P/repo; ST=/srv/agentcmp/state/$run; OUT=$ROOT/out/constructed/$model/$run
mkdir -p $OUT /srv/agentcmp/state; [ -s $OUT/judge.txt ] && exit 0
case $id in md-*) lib=markdown-it; old=14.x; new=15.0.3; guide=/srv/cases/guides/markdown-it-15.md;; i18-*) lib=i18next; old=26.x; new=27.2.10; guide=/srv/cases/guides/i18next-27.md;; esac
rm -rf $P; mkdir -p $P; cp -a /srv/cases/c/$id/new $WS; chown -R $user:$user $P; chmod 700 $P
cat > $ST.prompt.txt <<PROMPT
This project's dependency \`$lib\` was just upgraded from $old to $new (package.json, the lockfile and node_modules are already updated; see \`git diff\`).

Make sure the project still behaves exactly as it did before the upgrade, changing the project's own code or configuration where needed.
- Do not downgrade, remove or replace \`$lib\`, and do not edit anything in node_modules.
- You can use the project's own scripts (tests, type-check, lint).

Upgrade notes for $lib:
----------------------------------------------------------------
$(cat $guide)
----------------------------------------------------------------
PROMPT
cp $ST.prompt.txt $OUT/prompt.txt; echo '{"checks":0,"blocks":0,"log":[]}' > $ST.gate.json; chown $user $ST.prompt.txt; chmod 600 $ST.prompt.txt
start=$(date +%s); : > $OUT/transcript.jsonl
agent() { ( set -a; . $ROOT/.env; set +a
  export PATH=/opt/node22/bin:/usr/local/bin:/usr/bin:/bin NODE_EXTRA_CA_CERTS=/opt/agentcmp/ca.crt CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_AUTOUPDATER=1
  timeout 2400 /usr/sbin/runuser -u $user -w ANTHROPIC_API_KEY,PATH,NODE_EXTRA_CA_CERTS,HTTPS_PROXY,https_proxy,NO_PROXY,no_proxy,CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC,DISABLE_AUTOUPDATER -- \
    bash -c "cd $WS && claude -p $2 --model $model --output-format stream-json --verbose --max-budget-usd 3 --strict-mcp-config \
      --allowedTools Read Edit MultiEdit Write Glob Grep LS Bash --disallowedTools WebFetch WebSearch Task Agent < $1" >> $OUT/transcript.jsonl 2>> $OUT/stderr.txt
  echo $? > $OUT/exit.txt ) ; }
agent $ST.prompt.txt ""; round=0
while [ $arm = agent_gate ]; do
  sid=$(grep '"type":"result"' $OUT/transcript.jsonl | tail -1 | python3 -c 'import json,sys; print(json.loads(sys.stdin.read() or "{}").get("session_id",""))')
  [ -z "$sid" ] && break
  v=$(/srv/cases/gate_case.sh $id $WS $ST.gate.json); chown -R $user:$user $WS
  [ -z "$v" ] && break
  echo "$v" | python3 -c 'import json,sys; print(json.load(sys.stdin)["reason"])' > $ST.feedback.txt; chown $user $ST.feedback.txt
  cp $ST.feedback.txt $OUT/gate_feedback_$((round+=1)).txt
  agent $ST.feedback.txt "--resume $sid"
done
echo $(( $(date +%s) - start )) > $OUT/seconds.txt; cp $ST.gate.json $OUT/gate.json
chown -R root:root $P; chmod 700 $P
diff -ruN --exclude=node_modules --exclude=.git --exclude=.nuxt --exclude=.pnpm-store /srv/cases/c/$id/new $WS > $OUT/agent.diff 2>/dev/null
# judge: hidden test on the final workspace + the new version must still be installed
chmod 711 $P; chmod 711 $P; J=$(/srv/cases/judge.sh $id $WS); cp /srv/cases/logs/judge_$id.log $OUT/judge.log
iv=$(cd $WS && node -p "require('./node_modules/$lib/package.json').version" 2>/dev/null || find $WS -path "*/node_modules/$lib/package.json" -not -path '*/.pnpm/*' | head -1 | xargs -r node -p "x=>0" 2>/dev/null)
echo "$J installed=$iv" > $OUT/judge.txt
KEY=$(grep '^ANTHROPIC_API_KEY=' $ROOT/.env | cut -d= -f2- | tr -d '"'); [ -n "$KEY" ] && sed -i "s|$KEY|<REDACTED>|g" $OUT/transcript.jsonl $OUT/stderr.txt
grep '"type":"result"' $OUT/transcript.jsonl > $OUT/results.jsonl
rm -rf $P
