const institutionStreams = new Map(); // institutionId -> Set<res>
const superAdminStreams = new Set();

function addToBucket(bucketMap, key, res) {
    if (!key) return;
    if (!bucketMap.has(key)) {
        bucketMap.set(key, new Set());
    }
    bucketMap.get(key).add(res);
}

function removeFromBucket(bucketMap, key, res) {
    if (!key || !bucketMap.has(key)) return;
    const set = bucketMap.get(key);
    set.delete(res);
    if (set.size === 0) {
        bucketMap.delete(key);
    }
}

export function registerSseClient({ req, res, user }) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
    }

    const instId = (user.activeInstitution?._id || user.activeInstitution || user.institution?._id || user.institution || '').toString();
    const isSuperAdmin = user.role === 'super_admin';

    if (isSuperAdmin) {
        superAdminStreams.add(res);
    } else if (instId) {
        addToBucket(institutionStreams, instId, res);
    }

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, institutionId: instId || null })}\n\n`);

    const heartbeat = setInterval(() => {
        try {
            res.write(': ping\n\n');
        } catch {
            clearInterval(heartbeat);
        }
    }, 25000);

    req.on('close', () => {
        clearInterval(heartbeat);
        if (isSuperAdmin) {
            superAdminStreams.delete(res);
        } else if (instId) {
            removeFromBucket(institutionStreams, instId, res);
        }
    });
}

export function emitInstitutionRealtimeEvent(institutionId, payload) {
    const instKey = institutionId ? institutionId.toString() : '';
    const serialized = `event: activity\ndata: ${JSON.stringify(payload)}\n\n`;

    if (instKey && institutionStreams.has(instKey)) {
        for (const res of institutionStreams.get(instKey)) {
            try {
                res.write(serialized);
            } catch {
                removeFromBucket(institutionStreams, instKey, res);
            }
        }
    }

    for (const res of superAdminStreams) {
        try {
            res.write(serialized);
        } catch {
            superAdminStreams.delete(res);
        }
    }
}

export default {
    registerSseClient,
    emitInstitutionRealtimeEvent,
};
