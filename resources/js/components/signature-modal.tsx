import { Check, Eraser, PenTool, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent } from 'react';
import { cn } from '@/lib/utils';

export type SignaturePayload = {
    useExisting: boolean;
    signatureData: string | null;
    signatureFile: File | null;
};

type SignatureModalProps = {
    open: boolean;
    existingSignatureUrl: string | null;
    processing: boolean;
    onClose: () => void;
    onConfirm: (payload: SignaturePayload) => void;
};

export function SignatureModal({
    open,
    existingSignatureUrl,
    processing,
    onClose,
    onConfirm,
}: SignatureModalProps) {
    const [mode, setMode] = useState<'existing' | 'draw' | 'upload'>(
        existingSignatureUrl ? 'existing' : 'draw',
    );
    const [hasDrawn, setHasDrawn] = useState(false);
    const [uploadedFile, setUploadedFile] = useState<File | null>(null);
    const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
        if (open) {
            setMode(existingSignatureUrl ? 'existing' : 'draw');
            setHasDrawn(false);
            setUploadedFile(null);
            setUploadedPreview(null);
        }
    }, [open, existingSignatureUrl]);

    useEffect(() => {
        return () => {
            if (uploadedPreview) {
                URL.revokeObjectURL(uploadedPreview);
            }
        };
    }, [uploadedPreview]);

    if (!open) {
        return null;
    }

    function getCanvasPoint(event: PointerEvent<HTMLCanvasElement>) {
        const canvas = canvasRef.current;
        if (!canvas) {
            return { x: 0, y: 0 };
        }
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;

        return {
            x: (event.clientX - rect.left) * scaleX,
            y: (event.clientY - rect.top) * scaleY,
        };
    }

    function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) {
            return;
        }
        canvas.setPointerCapture(event.pointerId);
        const { x, y } = getCanvasPoint(event);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        setIsDrawing(true);
    }

    function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
        if (!isDrawing) {
            return;
        }
        const ctx = canvasRef.current?.getContext('2d');
        if (!ctx) {
            return;
        }
        const { x, y } = getCanvasPoint(event);
        ctx.lineTo(x, y);
        ctx.stroke();
        if (!hasDrawn) {
            setHasDrawn(true);
        }
    }

    function handlePointerUp(event: PointerEvent<HTMLCanvasElement>) {
        if (!isDrawing) {
            return;
        }
        canvasRef.current?.releasePointerCapture(event.pointerId);
        setIsDrawing(false);
    }

    function clearCanvas() {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) {
            return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setHasDrawn(false);
    }

    function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0] ?? null;
        if (!file) {
            return;
        }
        if (uploadedPreview) {
            URL.revokeObjectURL(uploadedPreview);
        }
        setUploadedFile(file);
        setUploadedPreview(URL.createObjectURL(file));
    }

    function handleSubmit() {
        if (mode === 'existing' && existingSignatureUrl) {
            onConfirm({
                useExisting: true,
                signatureData: null,
                signatureFile: null,
            });
            return;
        }

        if (mode === 'draw' && hasDrawn && canvasRef.current) {
            onConfirm({
                useExisting: false,
                signatureData: canvasRef.current.toDataURL('image/png'),
                signatureFile: null,
            });
            return;
        }

        if (mode === 'upload' && uploadedFile) {
            onConfirm({
                useExisting: false,
                signatureData: null,
                signatureFile: uploadedFile,
            });
        }
    }

    const canSubmit =
        !processing &&
        ((mode === 'existing' && Boolean(existingSignatureUrl)) ||
            (mode === 'draw' && hasDrawn) ||
            (mode === 'upload' && Boolean(uploadedFile)));

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signature-modal-title"
        >
            <div className="w-full max-w-lg rounded-3xl bg-surface p-6 shadow-xl">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h2
                            id="signature-modal-title"
                            className="font-display text-lg font-bold text-ink"
                        >
                            Tanda Tangan Pembimbing Industri
                        </h2>
                        <p className="mt-1 text-xs text-muted">
                            Sertakan tanda tangan PNG untuk menyelesaikan
                            penyimpanan nilai PKL.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={processing}
                        className="rounded-xl p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                        aria-label="Tutup modal"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {existingSignatureUrl && mode === 'existing' ? (
                    <div className="mt-5 space-y-4">
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-white p-4">
                            <img
                                src={existingSignatureUrl}
                                alt="Tanda tangan tersimpan"
                                className="max-h-32 object-contain"
                            />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => setMode('draw')}
                                disabled={processing}
                                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
                            >
                                Ganti TTD
                            </button>
                            <button
                                type="button"
                                onClick={handleSubmit}
                                disabled={!canSubmit}
                                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-primary-strong disabled:opacity-60"
                            >
                                <Check className="size-4" />
                                {processing ? 'Menyimpan...' : 'Gunakan TTD Ini & Simpan'}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="mt-5 space-y-4">
                        <div className="flex items-center gap-2 rounded-2xl bg-surface-2 p-1">
                            <button
                                type="button"
                                onClick={() => setMode('draw')}
                                className={cn(
                                    'flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                                    mode === 'draw'
                                        ? 'bg-surface text-ink shadow-xs'
                                        : 'text-muted hover:text-ink',
                                )}
                            >
                                <PenTool className="size-3.5" />
                                Gambar TTD
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode('upload')}
                                className={cn(
                                    'flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                                    mode === 'upload'
                                        ? 'bg-surface text-ink shadow-xs'
                                        : 'text-muted hover:text-ink',
                                )}
                            >
                                <Upload className="size-3.5" />
                                Upload PNG
                            </button>
                        </div>

                        {mode === 'draw' ? (
                            <div className="space-y-2">
                                <div className="overflow-hidden rounded-2xl border border-dashed border-border bg-white">
                                    <canvas
                                        ref={canvasRef}
                                        width={480}
                                        height={200}
                                        onPointerDown={handlePointerDown}
                                        onPointerMove={handlePointerMove}
                                        onPointerUp={handlePointerUp}
                                        onPointerCancel={handlePointerUp}
                                        className="h-44 w-full touch-none cursor-crosshair"
                                    />
                                </div>
                                <div className="flex items-center justify-between text-xs text-muted">
                                    <span>Goreskan tanda tangan pada area di atas</span>
                                    <button
                                        type="button"
                                        onClick={clearCanvas}
                                        className="inline-flex items-center gap-1 font-semibold text-ink hover:text-primary"
                                    >
                                        <Eraser className="size-3.5" />
                                        Ulangi
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-2/60 p-6 text-center transition-colors hover:border-primary/50">
                                    <Upload className="size-6 text-muted" />
                                    <span className="mt-2 text-xs font-semibold text-ink">
                                        {uploadedFile
                                            ? uploadedFile.name
                                            : 'Pilih file gambar PNG (maks. 2MB)'}
                                    </span>
                                    <input
                                        type="file"
                                        accept="image/png"
                                        onChange={handleFileChange}
                                        className="sr-only"
                                    />
                                </label>
                                {uploadedPreview && (
                                    <div className="flex justify-center rounded-2xl border border-border bg-white p-3">
                                        <img
                                            src={uploadedPreview}
                                            alt="Preview TTD"
                                            className="max-h-28 object-contain"
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex items-center justify-between gap-3 pt-1">
                            {existingSignatureUrl ? (
                                <button
                                    type="button"
                                    onClick={() => setMode('existing')}
                                    disabled={processing}
                                    className="text-xs font-semibold text-muted hover:text-ink"
                                >
                                    Kembali ke TTD tersimpan
                                </button>
                            ) : (
                                <span />
                            )}
                            <button
                                type="button"
                                onClick={handleSubmit}
                                disabled={!canSubmit}
                                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-primary-strong disabled:opacity-60"
                            >
                                <Check className="size-4" />
                                {processing ? 'Menyimpan...' : 'Simpan Nilai & TTD'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
