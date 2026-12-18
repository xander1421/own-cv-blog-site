---
title: "Mastering Rolling Updates: The Art of Zero-Downtime Deployments"
seoTitle: "Rolling Updates: Zero-Downtime Deploys"
date: "2025-10-10"
updated: "2026-12-18"
description: "Zero-downtime rolling updates in Kubernetes and ECS: maxSurge/maxUnavailable, native preStop sleep, readiness probes, expand-contract migrations, and rollback."
tags: ["DevOps", "Kubernetes", "Deployment Strategies", "High Availability", "SRE"]
image: "./mastering-rolling-updates-zero-downtime-deployments.webp"
faqs:
  - q: "What is the safest maxSurge and maxUnavailable setting for zero downtime?"
    a: "Set maxUnavailable: 0 and maxSurge: 1 (or 25%) so Kubernetes starts and readiness-checks replacement pods before terminating any old pod, never dropping below desired capacity."
  - q: "Why do I still need a preStop sleep if my app handles SIGTERM?"
    a: "Kubernetes sends SIGTERM to the container and removes the pod from Service EndpointSlices concurrently. A 5–15 second native preStop sleep (lifecycle.preStop.sleep.seconds) lets kube-proxy and ingress controllers stop routing new traffic before your server stops accepting requests."
  - q: "Should a Kubernetes liveness probe check my database or Redis?"
    a: "No. Keep liveness probes process-local (return 200 if the server isn't deadlocked). Checking external dependencies in a liveness probe causes Kubernetes to restart every healthy pod during a transient database or cache blip."
  - q: "Does a PodDisruptionBudget stop a Deployment rolling update?"
    a: "No. PDBs only govern voluntary evictions such as node drains, upgrades, and Karpenter consolidation. Rolling update concurrency is controlled strictly by maxUnavailable and maxSurge."
---

It's 2 AM. Your team just pushed a critical security patch to production. Users are still actively shopping, chatting, streaming—completely unaware that you're replacing the very servers handling their requests. No downtime. No service interruption. Just a seamless transition from old to new.

This is the promise of rolling updates, and when done right, it's one of the most elegant deployment strategies available to modern DevOps teams. *(Updated December 2026: added missing Deployment `selector`, `startupProbe`, native `preStop.sleep` for distroless containers, corrected the expand-contract migration order, Go `PingContext` / `signal.NotifyContext`, and `kubectl rollout undo`.)*

## What Are Rolling Updates?

A rolling update is a deployment strategy that incrementally replaces instances of your application with new versions, ensuring that some instances remain available throughout the deployment process. Instead of taking down your entire application, updating it, and bringing it back up (the "big bang" approach), you update instances in batches while maintaining service availability.

Think of it like replacing planks on a bridge while people are still walking across—challenging, but absolutely possible with the right approach.

## Why Rolling Updates Matter

### The Zero-Downtime Imperative

In today's always-on digital economy, downtime is measured not just in lost revenue, but in damaged reputation and customer trust. Consider these realities:

- **Financial Impact**: For many e-commerce platforms, even 5 minutes of downtime during peak hours can mean tens of thousands in lost revenue
- **User Experience**: Modern users expect 24/7 availability. A maintenance window announcement feels antiquated
- **Competitive Advantage**: The ability to deploy features and fixes without service interruption is a genuine competitive differentiator

### Faster Feedback Loops

Rolling updates enable a progressive rollout model. You can:
- Deploy to a small percentage of your fleet first
- Monitor metrics and error rates in real-time
- Detect issues before they impact all users
- Roll back quickly if problems emerge

### Risk Mitigation

By updating incrementally, you create natural checkpoints. If instance 1 of 10 fails after update, you've impacted 10% of capacity, not 100%. This built-in safety mechanism is invaluable in production environments.

## How Rolling Updates Work: The Mechanics

At its core, a zero-downtime surge rolling update follows this pattern:

1. **Start the new version** on a surge instance/pod
2. **Run startup and readiness checks** to verify the new version can serve traffic
3. **Add the new instance** to the load balancer / EndpointSlice
4. **Remove an old instance** from routing (and wait for the deregistration delay + active requests to drain)
5. **Send `SIGTERM` and stop** the old version gracefully
6. **Repeat** for the next batch

### The Critical Details

The devil is in the details. Here's what actually happens behind the scenes:

**Health Checks Are Everything**

Your orchestrator relies on health checks to determine if a new instance is ready. You need two types:

- **Liveness probes**: Is the application running?
- **Readiness probes**: Is the application ready to serve traffic?

A common mistake is using the same endpoint for both. Your app might be "alive" (process running) but not "ready" (database connections not established).

**Connection Draining**

When you remove an instance from a load balancer, existing connections need time to complete. Good rolling update implementations:
- Stop sending new requests to the instance
- Wait for existing requests to complete (connection draining)
- Only then terminate the old version

Skip this, and you'll drop active requests—exactly what you're trying to avoid.

**Surge and Unavailable Instances**

In Kubernetes terms:
- **maxSurge**: How many extra instances you can create during update (e.g., 25% means for 4 instances, you can temporarily have 5)
- **maxUnavailable**: How many instances can be down during update (e.g., 25% means for 4 instances, at most 1 can be down)

These parameters control update speed vs. resource usage. More surge = faster updates but higher temporary resource consumption.

## Implementation Approaches

### Kubernetes RollingUpdate Strategy

Kubernetes makes rolling updates a first-class citizen:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web-app
spec:
  replicas: 4
  minReadySeconds: 10
  progressDeadlineSeconds: 600
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: web-app
  template:
    metadata:
      labels:
        app: web-app
    spec:
      terminationGracePeriodSeconds: 60
      containers:
      - name: app
        image: myapp:v2
        startupProbe:
          httpGet:
            path: /health/live
            port: 8080
          periodSeconds: 5
          failureThreshold: 30 # Up to 150s for cold starts before liveness takes over
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 8080
          periodSeconds: 5
          timeoutSeconds: 2
        livenessProbe:
          httpGet:
            path: /health/live
            port: 8080
          periodSeconds: 10
          timeoutSeconds: 2
        lifecycle:
          preStop:
            sleep:
              seconds: 10 # Native K8s sleep — works even in distroless/scratch images
```

**Why this configuration?**

- `maxSurge: 1, maxUnavailable: 0`: Never reduces capacity below desired state. Always maintains 4 instances, temporarily scaling to 5 during update.
- `startupProbe`: Protects slow-starting apps without inflating `livenessProbe.initialDelaySeconds`.
- `readinessProbe`: Checks every 5 seconds. The pod only joins EndpointSlices once this passes.
- `livenessProbe`: Checks process health every 10 seconds. If it fails repeatedly, kubelet restarts the container.
- `preStop.sleep`: Absorbs the EndpointSlice / load-balancer propagation race before `SIGTERM` arrives, without needing `/bin/sh` or `sleep` inside a [distroless container](/blog/your-app-got-hacked-now-what/).

### AWS ECS Rolling Deployments

Amazon ECS offers similar capabilities with different terminology:

```json
{
  "deploymentConfiguration": {
    "maximumPercent": 200,
    "minimumHealthyPercent": 100,
    "deploymentCircuitBreaker": {
      "enable": true,
      "rollback": true
    }
  }
}
```

- `minimumHealthyPercent: 100`: Never drop below desired capacity
- `maximumPercent: 200`: Can double capacity during deployment
- `deploymentCircuitBreaker`: Automatically rolls back failed deployments

### Docker Swarm

Docker Swarm's approach is similarly straightforward:

```bash
docker service update \
  --update-parallelism 2 \
  --update-delay 30s \
  --update-failure-action rollback \
  --image myapp:v2 \
  web-app
```

This updates 2 containers at a time, waits 30 seconds between batches, and automatically rolls back if updates fail.

## Best Practices for Production

### 1. Implement Comprehensive Health Checks

Your health checks should verify:
- Application process is running
- Critical dependencies are reachable (database, cache, etc.)
- Application can serve requests (not just that the port is open)

**Example readiness vs liveness handlers in Go:**

```go
// /health/live — process-local ONLY (never fail liveness because of a DB/cache blip)
func livenessHandler(w http.ResponseWriter, r *http.Request) {
    w.Header().Set("Content-Type", "application/json")
    w.WriteHeader(http.StatusOK)
    _, _ = w.Write([]byte(`{"status":"alive"}`))
}

// /health/ready — short bounded check against strictly required dependencies
func readinessHandler(w http.ResponseWriter, r *http.Request) {
    ctx, cancel := context.WithTimeout(r.Context(), 1500*time.Millisecond)
    defer cancel()
    w.Header().Set("Content-Type", "application/json")

    if err := db.PingContext(ctx); err != nil {
        w.WriteHeader(http.StatusServiceUnavailable)
        _ = json.NewEncoder(w).Encode(map[string]string{"status": "unready", "reason": "database unreachable"})
        return
    }
    // Only fail readiness on Redis if the app cannot degrade gracefully without it.
    if err := redisClient.Ping(ctx).Err(); err != nil {
        w.WriteHeader(http.StatusServiceUnavailable)
        _ = json.NewEncoder(w).Encode(map[string]string{"status": "unready", "reason": "cache unreachable"})
        return
    }

    w.WriteHeader(http.StatusOK)
    _, _ = w.Write([]byte(`{"status":"ready"}`))
}
```

### 2. Set Appropriate Timeouts

Configure timeouts at every layer:
- **Health check timeout**: How long to wait for health check response
- **Connection draining timeout**: How long to wait for existing connections
- **Update timeout**: Overall time limit for the entire rolling update

In Kubernetes:

```yaml
spec:
  progressDeadlineSeconds: 600  # Fail deployment if not done in 10 min
  minReadySeconds: 10           # Wait 10s after ready before continuing
  readinessProbe:
    timeoutSeconds: 5           # Health check must respond in 5s
    successThreshold: 1         # Must succeed once to be ready
    failureThreshold: 3         # Allow 3 failures before marking unready
```

### 3. Use PodDisruptionBudgets (Kubernetes)

Prevent rolling updates from causing capacity issues during node maintenance:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web-app-pdb
spec:
  minAvailable: 3
  selector:
    matchLabels:
      app: web-app
```

This ensures at least 3 pods stay available during **voluntary** evictions (node drains, cluster upgrades, Karpenter consolidation). *(Note: a PDB does not govern `Deployment` rolling updates — `maxUnavailable` does.)*

### 4. Implement Graceful Shutdown

Your application should handle termination signals properly:

```go
func main() {
    ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
    defer stop()

    server := &http.Server{
        Addr:              ":8080",
        ReadHeaderTimeout: 10 * time.Second,
    }

    go func() {
        if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
            log.Fatal(err)
        }
    }()

    <-ctx.Done()
    log.Println("SIGTERM received; draining in-flight requests...")

    // Keep shutdown timeout <= terminationGracePeriodSeconds - preStop.sleep
    shutdownCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
    defer cancel()

    if err := server.Shutdown(shutdownCtx); err != nil {
        log.Printf("forced shutdown: %v", err)
    }
    _ = db.Close()
    log.Println("Server exited gracefully")
}
```

### 5. Monitor Deployment Progress

Use metrics to track rollout health:

**Key metrics to watch:**
- **Error rate**: Should not spike during rollout
- **Response latency**: Should remain stable
- **Request success rate**: Should stay at baseline
- **Health check failures**: Should be zero or minimal

Set up alerts that automatically pause or rollback deployments if these metrics degrade.

<img src="/images/blog/mastering-rolling-updates-zero-downtime-deployments-body.webp" alt="Illustration of pods on a conveyor being replaced one by one without downtime" width="1200" height="686" loading="lazy" decoding="async" />

## Common Pitfalls and How to Avoid Them

### Pitfall 1: Database Migrations

**Problem**: New code expects new schema, but rolling update means old and new code run simultaneously.

**Solution**: Use the **expand-contract** pattern in strict order:

1. **Expand (DB first):** run a backward-compatible migration adding new nullable columns/tables (don't drop or rename old ones yet).
2. **Deploy dual-write/dual-read code:** reads from new or old, writes to both.
3. **Backfill** historical rows in small batches so you don't lock tables.
4. **Deploy new-only code** (reads and writes only the new column/table).
5. **Contract (DB last):** drop the old column/table once the previous release is past your rollback window.

### Pitfall 2: Incorrect Health Checks

**Problem**: Health check returns 200 before app is truly ready, causing traffic to fail.

**Solution**:
- Separate readiness from liveness
- Test dependencies in readiness probe
- Use initialDelaySeconds to account for startup time
- Don't check external services in liveness (they're not under your control)

### Pitfall 3: Insufficient Resources

**Problem**: Using maxSurge creates temporary resource spike, hitting cluster limits.

**Solution**:
- Set resource requests/limits on pods
- Ensure cluster has headroom for surge instances
- Or use maxSurge: 0 with maxUnavailable: 1 for resource-constrained environments (slower but no extra resources needed)

### Pitfall 4: Ignoring Connection Draining

**Problem**: Terminating pods immediately drops active connections.

**Solution**:
- Configure terminationGracePeriodSeconds
- Implement graceful shutdown in application
- Ensure load balancer respects connection draining

```yaml
spec:
  terminationGracePeriodSeconds: 60 # Must exceed preStop.sleep + app drain timeout
  containers:
  - name: app
    lifecycle:
      preStop:
        sleep:
          seconds: 10 # Prefer over exec ["/bin/sh","-c","sleep 10"] — works in distroless
```

Because Kubernetes sends `SIGTERM` and updates Service EndpointSlices **concurrently**, the `preStop` sleep keeps the app accepting straggler requests while kube-proxy, Cilium, and ingress controllers drop the pod IP from rotation.

### Pitfall 5: Too Aggressive Rollout

**Problem**: Updating many instances simultaneously increases risk if new version has issues.

**Solution**:
- Start with conservative maxSurge and maxUnavailable
- Use progressive delivery (canary) for high-risk changes
- Implement automatic rollback based on metrics

## When NOT to Use Rolling Updates

Rolling updates aren't always the right choice:

### Use Blue-Green Instead When:
- **Database migrations are complex**: Can't easily make backward-compatible changes
- **Need instant rollback**: Blue-green offers near-instantaneous rollback by switching traffic
- **Testing new infrastructure**: Want to validate entire new stack before switching

### Use Canary Instead When:
- **High-risk changes**: Want to test with small percentage of users first
- **Need gradual exposure**: Progressive rollout based on metrics (use **Argo Rollouts** or **Flagger** on Kubernetes — native `Deployment` has no metric-gated auto-rollback)
- **A/B testing features**: Want controlled comparison between versions

### Use Recreate Strategy When:
- **Breaking changes**: New and old versions absolutely cannot coexist
- **Resource constrained**: Can't afford any temporary surge in resource usage
- **Development/staging environments**: Downtime is acceptable

## Monitoring and Validation

Successful rolling updates require robust monitoring:

### Pre-Deployment Checks
```bash
# Verify image tag/digest exists without downloading the full image
docker manifest inspect myapp:v2

# Check resource quotas
kubectl describe quota

# Verify manifest diff
kubectl diff -f deployment.yaml
```

### During Deployment (and Instant Rollback)
```bash
# Watch rollout status (exits non-zero if progressDeadlineSeconds fires)
kubectl rollout status deployment/web-app

# Monitor pod events
kubectl get events --sort-by=.lastTimestamp --watch

# Tail logs across ALL matching pods (not just one)
kubectl logs -l app=web-app -f --prefix

# Roll back immediately to the previous ReplicaSet if error rates spike
kubectl rollout undo deployment/web-app
```

### Post-Deployment Validation
- Run smoke tests against production
- Verify metrics dashboards (Grafana, Datadog, etc.)
- Check error tracking (Sentry, Rollbar, etc.)
- Monitor SLA metrics (uptime, latency, error rate)

## Real-World Example: Updating a Production API

Let's walk through a real scenario:

**Context**: API serving 1000 req/sec, 10 instances, need to deploy security patch

**Deployment configuration:**
```yaml
replicas: 10
rollingUpdate:
  maxSurge: 2        # Can temporarily have 12 instances
  maxUnavailable: 0  # Never drop below 10 instances
```

**Timeline:**

1. **T+0s**: Deployment starts, creates 2 new pods (v2)
2. **T+15s**: New pods pass health checks, join load balancer
3. **T+16s**: Terminate 2 old pods, create 2 more new pods
4. **T+31s**: Next 2 v2 pods ready, 2 more v1 pods terminated
5. **T+90s**: All 10 instances updated, 2 surge pods terminated

**Result**: Update completed in 90 seconds with zero dropped requests.

**Key success factors:**
- Fast health checks (5s interval)
- Proper readiness probe (waited for DB connections)
- Sufficient surge capacity (20% overhead acceptable)
- Application graceful shutdown (30s drain time)

## Conclusion

Rolling updates represent a mature, battle-tested approach to zero-downtime deployments. They're not magic—they require careful configuration, robust health checks, and monitoring—but when implemented correctly, they enable teams to deploy with confidence.

The key takeaways:

1. **Health checks are non-negotiable**: Invest time in making them accurate
2. **Understand your parameters**: maxSurge and maxUnavailable control everything
3. **Plan for the worst**: Implement graceful shutdown and connection draining
4. **Monitor actively**: Deployments should be observable events, not black boxes
5. **Know the alternatives**: Rolling updates aren't always the right choice

In production, the ability to update systems without downtime isn't just a nice-to-have—it's table stakes. Master rolling updates, and you'll have a deployment strategy that scales from small services to massive distributed systems.

Now go forth and deploy fearlessly. Your users won't even notice.
