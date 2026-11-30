---
name: system-design
description: System design knowledge base (notes from Alex Xu's "System Design Interview" vol 1-2, repo liquidslr/system-design-notes). Use when designing or reviewing an architecture, choosing between scaling options (cache, queue, sharding, replication), estimating capacity/QPS/storage, or designing a known system type (rate limiter, KV store, ID generator, URL shortener, crawler, notifications, feed, chat, autocomplete, video, file sync, geo/proximity, maps, message queue, metrics, event aggregation, reservations, email, object storage, leaderboard, payments, wallet, exchange).
---

# System design

Cheat sheet below. For depth on one design (numbers, trade-offs), read its chapter in `references/NN-*.md` if present, otherwise the matching folder of https://github.com/liquidslr/system-design-notes (book notes, no license: not copied here). To have them locally: `git clone --depth 1 https://github.com/liquidslr/system-design-notes` and copy each chapter's README into `references/`.

## Approach (ch. 03)
1. **Scope**: clarify features, users, scale (DAU, QPS, data size), read/write ratio, latency/consistency needs. Write assumptions down. Don't jump to a solution.
2. **High level**: box diagram (clients, LB, services, DB, cache, CDN, queue), API, data model, back-of-envelope check. Get buy-in.
3. **Deep dive**: only the 2-3 components that matter (bottlenecks, hot spots, failure modes).
4. **Wrap-up**: bottlenecks, failure/recovery, monitoring, next scale step (10x).
Avoid over-engineering: pick the simplest design that meets the stated scale.

## Scaling ladder (ch. 01)
Single server → separate DB → LB + stateless web tier (session in shared store) → DB replication (primary writes, replicas reads) → cache (read-through, TTL, eviction LRU; beware SPOF and consistency) → CDN for static assets → multi-DC (geoDNS, data sync) → message queue to decouple and absorb spikes → logging/metrics/automation → DB sharding (shard key choice, resharding, hotspot/celebrity, no cross-shard joins → denormalize).

## Estimation (ch. 02)
- Latency: memory ~100ns, SSD random read ~16µs–100µs, round trip same DC ~0.5ms, disk seek ~10ms, round trip cross-continent ~150ms. Memory fast, disk slow, compress before network, minimize cross-region trips.
- Availability: 99.9% ≈ 8.8h/yr down, 99.99% ≈ 52min/yr, 99.999% ≈ 5min/yr.
- QPS = DAU × requests/user/day / 86 400 (≈ 10^5 s); peak ≈ 2× avg. Storage = items/day × size × retention. Round numbers, label units.

## Building blocks (ch. 04-07, 19)
- **Rate limiter**: token bucket (bursts ok, default choice), leaking bucket (steady outflow), fixed window (edge burst problem), sliding window log (exact, memory heavy), sliding window counter (good approximation). Counters in Redis (INCR+EXPIRE / Lua for atomicity); return 429 + `X-Ratelimit-*` headers; place at API gateway or middleware.
- **Consistent hashing**: hash ring + virtual nodes → only k/n keys move when a node joins/leaves; even load. Used by Dynamo, Cassandra, Discord, Maglev.
- **KV store / distributed DB**: CAP (pick CP or AP under partition). Partition with consistent hashing; replicate to N nodes; quorum W+R>N for strong consistency; conflicts via vector clocks; failure detection via gossip; sloppy quorum + hinted handoff (temporary), Merkle trees anti-entropy (permanent). Write path: commit log → memtable → SSTable; read: memtable → bloom filter → SSTables.
- **Unique IDs**: UUID (no coordination, 128-bit, not sortable), ticket server (SPOF), Snowflake 64-bit = sign | 41 bits timestamp | 5 DC | 5 machine | 12 sequence (sortable, needs NTP).
- **Message queue (Kafka-like)**: topics → partitions (ordering per partition, key-based routing), append-only WAL segments on disk, consumer groups (one consumer per partition in a group), offsets committed by consumers, rebalancing via coordinator. Replication with leader + ISR; ack=0/1/all trades latency vs durability. Delivery: at-most-once, at-least-once (+ idempotent consumer), exactly-once (costly).

## Classic design choices (ch. 08-18)
- **URL shortener**: 301 (cacheable) vs 302 (analytics); base62 of unique ID (no collisions) vs hash + collision check (bloom filter); cache hot redirects.
- **Web crawler**: BFS frontier with priority + politeness queues (one host per worker queue), robots.txt cache, DNS cache, content dedup via hash/fingerprint, URL seen via bloom filter, spider-trap limits.
- **Notifications**: services → queue per channel (APNs, FCM, SMS, email) → workers; retry with backoff, dedup by event id, templates, user settings, rate limits, tracking.
- **News feed**: fanout on write (push, fast reads) for normal users, fanout on read (pull) for celebrities → hybrid. Feed cache stores IDs only; hydrate from content/user caches.
- **Chat**: WebSocket for real time (stateful chat servers, service discovery to pick one), HTTP for the rest; KV store (HBase/Cassandra) for messages; per-channel sortable message ID; presence via heartbeat; group chat = per-user inbox (small groups).
- **Autocomplete**: trie with cached top-k per node; built offline from query logs (analytics → aggregator → workers), served from cache; shard by prefix with balance.
- **YouTube / video**: pre-signed upload to blob storage, transcoding DAG (split, encode, thumbnails, watermark) via queues, CDN for popular content only (long tail from origin), resumable upload.
- **Google Drive**: block-level storage (chunks ~4MB, dedup by hash, delta sync, compression, encryption), metadata DB strongly consistent (ACID), long polling for change notifications, conflict = first writer wins, other gets a conflict copy.
- **Proximity / nearby**: geohash (prefix = cell, check 8 neighbours) or quadtree (in-memory, adaptive) or S2; read-heavy → replicas + cache by geohash. Nearby friends: WebSocket + Redis pub/sub per user channel, location cache with TTL.
- **Maps**: pre-rendered tiles via CDN (geohash tile URLs), routing on tiled hierarchical graph, ETA with live traffic, location updates batched into Kafka.

## Data-intensive systems (ch. 20-28)
- **Metrics/alerting**: time-series DB (InfluxDB/Prometheus), pull vs push collection, Kafka buffer, downsampling + retention tiers, alert manager with dedup and routing.
- **Event aggregation (ad clicks)**: Kafka → stream aggregation (MapReduce DAG) → DB; event time vs processing time, watermark for late events, tumbling/sliding windows; exactly-once via offset + result atomic commit; Lambda vs Kappa architecture; reconciliation with batch.
- **Hotel reservation**: idempotency key on reservation; prevent double booking with DB constraint (`CHECK total_reserved <= total_inventory`) or optimistic locking (version column) over pessimistic locks; inventory cache + DB as source of truth; microservice data consistency via saga or 2PC.
- **Email**: metadata in NoSQL partitioned by user_id, attachments in object storage, WebSocket for push, search via Elasticsearch or custom LSM, SMTP outgoing queue with reputation/anti-spam.
- **Object storage (S3)**: split metadata (DB) from data (append-only data nodes); many small objects packed into large files; durability via replication or erasure coding (8+4 → 1.5× overhead vs 3×); checksums; versioning; multipart upload; garbage collection/compaction.
- **Leaderboard**: Redis sorted set (ZINCRBY, ZREVRANGE, ZREVRANK) O(log n); shard by score range for scale; MySQL only at small scale.
- **Payments**: pay-in/pay-out flow via PSP (hosted page, no card data stored → PCI), double-entry ledger, idempotency key (exactly-once = retry + idempotency), reconciliation with PSP settlement files, async retry queue + dead letter queue, handle timeouts as unknown state.
- **Digital wallet**: balance transfer needs distributed transactions → 2PC (blocking), TC/C (compensations), saga (sequential compensations); or event sourcing (commands → events → state, replayable, auditable) + CQRS; reproducibility and audit as key requirement.
- **Stock exchange**: matching engine single-threaded per symbol, deterministic, in-memory order book (price levels as doubly linked lists); sequencer stamps orders/executions; low latency via mmap message bus on one server, no network hops on critical path; hot-warm failover replaying event log; market data via multicast.

## Chapter index (source repo folders `NN. Name/`)
01 scaling · 02 estimation · 03 framework · 04 rate-limiter · 05 consistent-hashing · 06 key-value-store · 07 unique-id-generator · 08 url-shortener · 09 web-crawler · 10 notification-system · 11 news-feed · 12 chat · 13 search-autocomplete · 14 youtube · 15 google-drive · 16 proximity-service · 17 nearby-friends · 18 google-maps · 19 distributed-message-queue · 20 metrics-monitoring · 21 ad-click-aggregation · 22 hotel-reservation · 23 distributed-email · 24 s3-object-storage · 25 gaming-leaderboard · 26 payment-system · 27 digital-wallet · 28 stock-exchange
