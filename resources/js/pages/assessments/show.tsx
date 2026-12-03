import { Link, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    CircleHelp,
    LoaderCircle,
    Minus,
    Plus,
    Save,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
    index as assessmentsIndex,
    update,
} from '@/actions/App/Http/Controllers/AssessmentController';
import { GradeInfoModal } from '@/components/grade-info-modal';
import { SignatureModal } from '@/components/signature-modal';
import type { SignaturePayload } from '@/components/signature-modal';
import { AppLayout } from '@/layouts/app-layout';
import { gradeFor, gradeStyles, qualificationFor } from '@/lib/grade';
import type { Grade } from '@/lib/grade';
import { cn } from '@/lib/utils';

type AspectScoreRow = {
    id: number;
    no: number;
    kemampuan: string;
    label: string | null;
    score: number | null;
    grade: Grade | null;
    qualification: string | null;
};

type AssessmentShowProps = {
    student: {
        id: number;
        name: string;
        nis: string;
        class: string | null;
        industry: string | null;
    };
    teknis: AspectScoreRow[];
    nonTeknis: AspectScoreRow[];
    can: { teknis: boolean; nonTeknis: boolean };
    existingSignatureUrl: string | null;
    pembimbingSignatureUrl: string | null;
};

type ScoresForm = {
    scores: Record<string, string>;
    labels: Record<string, string>;
    signature_data: string | null;
    signature_file: File | null;
    use_existing_signature: boolean;
    _method?: 'put';
};

export default function AssessmentShow({
    student,
    teknis,
    nonTeknis,
    can,
    existingSignatureUrl,
    pembimbingSignatureUrl,
}: AssessmentShowProps) {
    const form = useForm<ScoresForm>({
        scores: Object.fromEntries(
            [...teknis, ...nonTeknis].map((row) => [
                row.id,
                row.score === null ? '' : String(row.score),
            ]),
        ),
        labels: Object.fromEntries(
            teknis.map((row) => [row.id, row.label ?? row.kemampuan]),
        ),
        signature_data: null,
        signature_file: null,
        use_existing_signature: false,
    });

    const editable = can.teknis || can.nonTeknis;
    const [gradeInfoOpen, setGradeInfoOpen] = useState(false);
    const [signatureOpen, setSignatureOpen] = useState(false);

    function setScore(id: number, value: string) {
        form.setData('scores', { ...form.data.scores, [id]: value });
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        setSignatureOpen(true);
    }

    function submitWithSignature(payload: SignaturePayload) {
        form.transform((data) => ({
            ...data,
            _method: 'put',
            use_existing_signature: payload.useExisting,
            signature_data: payload.signatureData,
            signature_file: payload.signatureFile,
        }));

        form.post(update.url(student.id), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => setSignatureOpen(false),
        });
    }

    return (
        <AppLayout title="Rekap Penilaian">
            <form onSubmit={submit} className="space-y-5">
                <section className="rounded-3xl bg-surface p-5 sm:p-6">
                    <Link
                        href={assessmentsIndex.url()}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors hover:text-primary"
                    >
                        <ArrowLeft className="size-4" />
                        Kembali ke daftar
                    </Link>
                    <div className="mt-4 flex flex-col gap-1">
                        <h2 className="text-lg font-bold text-ink">
                            {student.name}
                        </h2>
                        <p className="text-sm text-muted">
                            NIS {student.nis}
                            {student.class ? ` · ${student.class}` : ''}
                            {student.industry ? ` · ${student.industry}` : ''}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setGradeInfoOpen(true)}
                        aria-label="Informasi grade"
                        className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
                    >
                        <CircleHelp className="size-4" />
                        Informasi grade
                    </button>
                </section>

                <ScoreTable
                    title="Aspek Non-Teknis"
                    subtitle="Dinilai pembimbing industri"
                    rows={nonTeknis}
                    editable={can.nonTeknis}
                    scores={form.data.scores}
                    errors={form.errors}
                    onChange={setScore}
                    labels={form.data.labels}
                    onLabelChange={(id, value) =>
                        form.setData('labels', {
                            ...form.data.labels,
                            [id]: value,
                        })
                    }
                    labelEditable={false}
                />

                <ScoreTable
                    title="Aspek Teknis"
                    subtitle="Dinilai pembimbing industri"
                    rows={teknis}
                    editable={can.teknis}
                    scores={form.data.scores}
                    errors={form.errors}
                    onChange={setScore}
                    labels={form.data.labels}
                    onLabelChange={(id, value) =>
                        form.setData('labels', {
                            ...form.data.labels,
                            [id]: value,
                        })
                    }
                    labelEditable={can.teknis}
                />

                {editable && (
                    <div className="flex items-center justify-end gap-3">
                        {form.recentlySuccessful && (
                            <span className="text-sm font-medium text-positive">
                                Tersimpan
                            </span>
                        )}
                        <button
                            type="submit"
                            disabled={form.processing}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
                        >
                            {form.processing ? (
                                <LoaderCircle className="size-4 animate-spin" />
                            ) : (
                                <Save className="size-4" />
                            )}
                            Simpan nilai
                        </button>
                    </div>
                )}
                {pembimbingSignatureUrl && (
                    <section className="rounded-3xl bg-surface p-5 sm:p-6">
                        <h3 className="font-display text-sm font-bold text-ink">
                            Tanda Tangan Pembimbing Industri
                        </h3>
                        <div className="mt-3 inline-flex rounded-2xl border border-border bg-white p-3">
                            <img
                                src={pembimbingSignatureUrl}
                                alt="Tanda tangan pembimbing industri"
                                className="max-h-24 object-contain"
                            />
                        </div>
                    </section>
                )}
            </form>
            <GradeInfoModal
                open={gradeInfoOpen}
                onClose={() => setGradeInfoOpen(false)}
            />
            <SignatureModal
                open={signatureOpen}
                existingSignatureUrl={existingSignatureUrl}
                processing={form.processing}
                onClose={() => setSignatureOpen(false)}
                onConfirm={submitWithSignature}
            />
        </AppLayout>
    );
}

function ScoreTable({
    title,
    subtitle,
    rows,
    editable,
    scores,
    errors,
    onChange,
    labels,
    onLabelChange,
    labelEditable,
}: {
    title: string;
    subtitle: string;
    rows: AspectScoreRow[];
    editable: boolean;
    scores: Record<string, string>;
    errors: Partial<Record<string, string>>;
    onChange: (id: number, value: string) => void;
    labels: Record<string, string>;
    onLabelChange: (id: number, value: string) => void;
    labelEditable: boolean;
}) {
    function handleStep(rowId: number, currentRaw: string, delta: number) {
        const currentNum = currentRaw === '' ? null : Number(currentRaw);
        let next: number;

        if (currentNum === null || Number.isNaN(currentNum)) {
            next = delta > 0 ? 75 : 70;
        } else {
            next = Math.min(100, Math.max(0, currentNum + delta));
        }

        onChange(rowId, String(next));
    }

    return (
        <section className="rounded-3xl bg-surface p-5 sm:p-6">
            <div className="flex flex-col gap-0.5">
                <h3 className="text-base font-bold text-ink">{title}</h3>
                <p className="text-sm text-muted">{subtitle}</p>
            </div>

            {rows.length === 0 ? (
                <p className="mt-5 rounded-2xl border border-dashed border-line py-8 text-center text-sm text-muted">
                    Belum ada aspek pada kategori ini.
                </p>
            ) : (
                <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-160 table-fixed border-collapse text-left text-sm">
                        <thead>
                            <tr className="text-xs font-semibold tracking-wide text-muted uppercase">
                                <th className="w-12 pb-3 font-semibold">No</th>
                                <th className="pr-6 pb-3 font-semibold">
                                    Kemampuan
                                </th>
                                <th className="w-44 pb-3 font-semibold">
                                    Nilai
                                </th>
                                <th className="w-24 pb-3 font-semibold">
                                    Grade
                                </th>
                                <th className="w-40 pb-3 font-semibold">
                                    Keterangan
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {rows.map((row) => {
                                const raw = scores[row.id] ?? '';
                                const currentNum =
                                    raw === '' || Number.isNaN(Number(raw))
                                        ? null
                                        : Number(raw);
                                const liveScore =
                                    editable && raw !== ''
                                        ? Number(raw)
                                        : row.score;
                                const grade = editable
                                    ? gradeFor(liveScore)
                                    : row.grade;
                                const qualification = editable
                                    ? qualificationFor(liveScore)
                                    : row.qualification;
                                const error = errors[`scores.${row.id}`];

                                return (
                                    <tr key={row.id}>
                                        <td className="py-4 align-middle text-ink/80">
                                            {row.no}
                                        </td>
                                        <td className="py-4 pr-6 align-middle font-medium text-ink">
                                            {labelEditable ? (
                                                <input
                                                    value={labels[row.id] ?? ''}
                                                    onChange={(event) =>
                                                        onLabelChange(
                                                            row.id,
                                                            event.target.value,
                                                        )
                                                    }
                                                    placeholder="Tulis kemampuan teknis (cth. Pemrograman Web, Desain UI, dll)"
                                                    className="w-full rounded-xl border border-line bg-canvas/40 px-3.5 py-2 text-sm text-ink transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                                                />
                                            ) : (
                                                (row.label ?? row.kemampuan)
                                            )}
                                        </td>
                                        <td className="py-4 align-middle">
                                            {editable ? (
                                                <div>
                                                    <div className="flex w-36 items-center overflow-hidden rounded-xl border border-line bg-canvas/40 shadow-2xs transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                                                        <button
                                                            type="button"
                                                            disabled={
                                                                currentNum !==
                                                                    null &&
                                                                currentNum <= 0
                                                            }
                                                            onClick={(e) =>
                                                                handleStep(
                                                                    row.id,
                                                                    raw,
                                                                    e.shiftKey
                                                                        ? -5
                                                                        : -1,
                                                                )
                                                            }
                                                            className="flex size-9 shrink-0 items-center justify-center text-muted transition-colors hover:bg-canvas hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                                                            title="Kurangi nilai (-1, Shift: -5)"
                                                            aria-label="Kurangi nilai"
                                                        >
                                                            <Minus className="size-3.5" />
                                                        </button>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            value={raw}
                                                            onChange={(event) =>
                                                                onChange(
                                                                    row.id,
                                                                    event.target
                                                                        .value,
                                                                )
                                                            }
                                                            placeholder="0-100"
                                                            className="w-full min-w-0 [appearance:textfield] bg-transparent px-1 py-1.5 text-center text-sm font-semibold text-ink placeholder:text-muted/60 focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                        />
                                                        <button
                                                            type="button"
                                                            disabled={
                                                                currentNum !==
                                                                    null &&
                                                                currentNum >=
                                                                    100
                                                            }
                                                            onClick={(e) =>
                                                                handleStep(
                                                                    row.id,
                                                                    raw,
                                                                    e.shiftKey
                                                                        ? 5
                                                                        : 1,
                                                                )
                                                            }
                                                            className="flex size-9 shrink-0 items-center justify-center text-muted transition-colors hover:bg-canvas hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                                                            title="Tambah nilai (+1, Shift: +5)"
                                                            aria-label="Tambah nilai"
                                                        >
                                                            <Plus className="size-3.5" />
                                                        </button>
                                                    </div>
                                                    {error && (
                                                        <p className="mt-1 text-xs font-medium text-red-500">
                                                            {error}
                                                        </p>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-ink/80">
                                                    {row.score ?? '—'}
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-4 align-middle">
                                            {grade ? (
                                                <span
                                                    className={cn(
                                                        'inline-flex rounded-full px-2 py-0.5 text-xs font-bold',
                                                        gradeStyles[grade],
                                                    )}
                                                >
                                                    {grade}
                                                </span>
                                            ) : (
                                                <span className="text-muted">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-4 align-middle text-ink/80">
                                            {qualification ?? '—'}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
