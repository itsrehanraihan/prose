#!/bin/sh
# Waits until the local model has been idle for 30 seconds, then runs the given command. Gives up after 3 hours.
idle=0; waited=0
echo "Waiting for the local model, something else uses it"
while [ "$idle" -lt 6 ]; do
  lanes=$(curl -s -m 5 http://127.0.0.1:8080/metrics | awk '$1 == "splash_state_active_lanes" {print $2}')
  if [ "$lanes" = 0 ]; then idle=$((idle + 1)); else idle=0; fi
  waited=$((waited + 5)); [ "$waited" -gt 10800 ] && { echo "The model stayed busy for 3 hours"; exit 1; }
  sleep 5
done
echo "Model idle, starting at $(date +%H:%M:%S)"
exec "$@"
