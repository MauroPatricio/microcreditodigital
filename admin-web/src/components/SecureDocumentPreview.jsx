import React, { useEffect, useState } from 'react';
import api from '../api';

export function isImageDocument(doc) {
    if (!doc) return false;
    const fileType = String(doc.fileType || '').toLowerCase();
    const fileName = String(doc.fileName || doc.originalName || doc.path || doc.fileUrl || '').toLowerCase();
    return fileType.includes('image') || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(fileName);
}

export async function downloadSecureDocument(doc) {
    if (!doc?._id) return;
    const res = await api.get(`/documents/${doc._id}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', doc.fileName || doc.originalName || `${doc.type || 'documento'}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function SecureDocumentPreview({
    doc,
    style,
    imgStyle,
    alt,
    fallback = null,
    className = '',
    onClick,
}) {
    const [blobUrl, setBlobUrl] = useState(null);
    const [loading, setLoading] = useState(Boolean(doc?._id));
    const [error, setError] = useState(false);

    useEffect(() => {
        let active = true;
        let createdUrl = null;

        if (!doc?._id) {
            setBlobUrl(null);
            setLoading(false);
            setError(false);
            return undefined;
        }

        const load = async () => {
            setLoading(true);
            setError(false);
            try {
                const res = await api.get(`/documents/${doc._id}/view`, { responseType: 'blob' });
                if (!active) return;
                if (res?.data) {
                    createdUrl = URL.createObjectURL(res.data);
                    setBlobUrl(createdUrl);
                } else {
                    setError(true);
                }
            } catch {
                if (active) setError(true);
            } finally {
                if (active) setLoading(false);
            }
        };

        load();

        return () => {
            active = false;
            if (createdUrl) {
                try {
                    URL.revokeObjectURL(createdUrl);
                } catch {
                    // ignore
                }
            }
        };
    }, [doc?._id]);

    if (!doc?._id) return fallback;

    if (loading) {
        return (
            <div
                className={className}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.78rem',
                    color: 'var(--text-muted, #94a3b8)',
                    ...style,
                }}
            >
                A carregar...
            </div>
        );
    }

    if (error || !blobUrl) {
        return fallback || (
            <div
                className={className}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.78rem',
                    color: '#ef4444',
                    textAlign: 'center',
                    padding: '0.5rem',
                    ...style,
                }}
            >
                Ficheiro indisponível
            </div>
        );
    }

    if (isImageDocument(doc)) {
        return (
            <img
                src={blobUrl}
                alt={alt || doc.fileName || doc.type || 'Documento'}
                className={className}
                onClick={onClick}
                style={{
                    objectFit: 'cover',
                    display: 'block',
                    ...style,
                    ...imgStyle,
                }}
            />
        );
    }

    return (
        <iframe
            src={blobUrl}
            title={alt || doc.fileName || doc.type || 'PDF'}
            className={className}
            style={{
                border: 'none',
                width: '100%',
                height: '100%',
                ...style,
            }}
        />
    );
}
