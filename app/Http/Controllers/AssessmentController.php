<?php

namespace App\Http\Controllers;

use App\Exports\AssessmentExport;
use App\Http\Controllers\Concerns\ScopesStudentsByRole;
use App\Http\Requests\AssessmentRequest;
use App\Models\AspekProduktif;
use App\Models\Classes;
use App\Models\Departemen;
use App\Models\Evaluation;
use App\Models\Student;
use App\Models\User;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class AssessmentController extends Controller
{
    use ScopesStudentsByRole;

    /**
     * Layer 1 — daftar jurusan yang memuat siswa dalam cakupan role.
     */
    public function index(Request $request): Response|RedirectResponse
    {
        /** @var User $user */
        $user = $request->user();

        // Siswa langsung diarahkan ke rekap miliknya sendiri.
        if ($user->hasRole('siswa')) {
            $student = $user->students;
            abort_if($student === null, 404);

            return redirect()->route('assessments.show', $student->id);
        }

        $aspectTotal = AspekProduktif::query()->count();
        $unassessedScope = $this->unassessedScope($aspectTotal);

        $counts = $this->scopedStudents($user)
            ->selectRaw('departemen_id, count(*) as total')
            ->groupBy('departemen_id')
            ->pluck('total', 'departemen_id');

        $unassessedCounts = $this->scopedStudents($user)
            ->where($unassessedScope)
            ->selectRaw('departemen_id, count(*) as total')
            ->groupBy('departemen_id')
            ->pluck('total', 'departemen_id');

        $departemens = Departemen::query()
            ->whereIn('id', $counts->keys())
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(fn (Departemen $departemen): array => [
                'id' => $departemen->id,
                'name' => $departemen->name,
                'students' => (int) $counts->get($departemen->id, 0),
                'unassessed' => (int) $unassessedCounts->get($departemen->id, 0),
            ]);

        return Inertia::render('assessments/index', [
            'departemens' => $departemens,
            'aspectTotal' => $aspectTotal,
            'scopeLabel' => $this->scopeLabel($user),
        ]);
    }

    /**
     * Layer 2 — daftar kelas (dalam satu jurusan) yang memuat siswa dalam cakupan.
     */
    public function classes(Request $request, Departemen $departemen): Response
    {
        /** @var User $user */
        $user = $request->user();

        $aspectTotal = AspekProduktif::query()->count();
        $unassessedScope = $this->unassessedScope($aspectTotal);

        $counts = $this->scopedStudents($user)
            ->where('departemen_id', $departemen->id)
            ->selectRaw('class_id, count(*) as total')
            ->groupBy('class_id')
            ->pluck('total', 'class_id');

        $unassessedCounts = $this->scopedStudents($user)
            ->where('departemen_id', $departemen->id)
            ->where($unassessedScope)
            ->selectRaw('class_id, count(*) as total')
            ->groupBy('class_id')
            ->pluck('total', 'class_id');

        $classes = Classes::query()
            ->whereIn('id', $counts->keys())
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(fn (Classes $class): array => [
                'id' => $class->id,
                'name' => $class->name,
                'students' => (int) $counts->get($class->id, 0),
                'unassessed' => (int) $unassessedCounts->get($class->id, 0),
            ]);

        return Inertia::render('assessments/classes', [
            'departemen' => ['id' => $departemen->id, 'name' => $departemen->name],
            'classes' => $classes,
            'aspectTotal' => $aspectTotal,
        ]);
    }

    /**
     * Layer 3 — daftar murid (dalam satu kelas) + ringkasan nilai.
     */
    public function students(Request $request, Classes $class): Response
    {
        /** @var User $user */
        $user = $request->user();

        $aspectTotal = AspekProduktif::query()->count();
        $unassessedScope = $this->unassessedScope($aspectTotal);
        $assessedScope = $this->assessedScope($aspectTotal);

        $search = trim((string) $request->query('search', ''));
        $status = trim((string) $request->query('status', ''));

        $scoped = $this->scopedStudents($user)->where('class_id', $class->id);

        $totalCount = (clone $scoped)->count();
        $sudahCount = (clone $scoped)->where($assessedScope)->count();
        $belumCount = (clone $scoped)->where($unassessedScope)->count();

        $students = $scoped
            ->with(['industries:id,name'])
            ->withCount([
                'evaluations' => fn (Builder $q) => $q->whereNotNull('score'),
            ])
            ->withAvg('evaluations as avg_score', 'score')
            ->when($status === 'sudah', $assessedScope)
            ->when($status === 'belum', $unassessedScope)
            ->when($search !== '', fn (Builder $query) => $query->where(
                fn (Builder $q) => $q->where('name', 'like', "%{$search}%")
                    ->orWhere('nis', 'like', "%{$search}%"),
            ))
            ->orderBy('name')
            ->paginate(10)
            ->withQueryString()
            ->through(function (Student $student) use ($aspectTotal): array {
                $rawAvg = $student->getAttribute('avg_score');
                $avg = $rawAvg === null ? null : (int) round((float) $rawAvg);

                return [
                    'id' => $student->id,
                    'name' => $student->name,
                    'nis' => $student->nis,
                    'industry' => $student->industries?->name,
                    'scored' => $student->evaluations_count,
                    'avg' => $avg,
                    'grade' => Evaluation::gradeFor($avg),
                    'is_complete' => $aspectTotal > 0 && $student->evaluations_count >= $aspectTotal,
                ];
            });

        $class->loadMissing('departemens:id,name');

        return Inertia::render('assessments/students', [
            'departemen' => $class->departemens
                ? ['id' => $class->departemens->id, 'name' => $class->departemens->name]
                : null,
            'class' => ['id' => $class->id, 'name' => $class->name],
            'students' => $students,
            'filters' => ['search' => $search, 'status' => $status],
            'statusCounts' => [
                'all' => $totalCount,
                'sudah' => $sudahCount,
                'belum' => $belumCount,
            ],
            'aspectTotal' => $aspectTotal,
        ]);
    }

    /**
     * Unduh berkas rekap nilai PKL seluruh siswa dalam satu kelas (.xlsx).
     */
    public function exportClass(Request $request, Classes $class): BinaryFileResponse
    {
        /** @var User $user */
        $user = $request->user();

        $query = $this->scopedStudents($user)->where('class_id', $class->id);
        if (! $user->hasAnyRole(['admin', 'wakasek'])) {
            abort_unless($query->exists(), 403);
        }

        $safeName = Str::slug($class->name) ?: "kelas-{$class->id}";

        return Excel::download(new AssessmentExport($query), "rekap-nilai-{$safeName}.xlsx");
    }

    /**
     * Unduh berkas rekap nilai PKL seluruh siswa dalam satu jurusan (.xlsx).
     */
    public function exportDepartemen(Request $request, Departemen $departemen): BinaryFileResponse
    {
        /** @var User $user */
        $user = $request->user();

        $query = $this->scopedStudents($user)->where('departemen_id', $departemen->id);
        if (! $user->hasAnyRole(['admin', 'wakasek'])) {
            abort_unless($query->exists(), 403);
        }

        $safeName = Str::slug($departemen->name) ?: "jurusan-{$departemen->id}";

        return Excel::download(new AssessmentExport($query), "rekap-nilai-{$safeName}.xlsx");
    }

    /**
     * Kondisi kueri siswa yang penilaiannya belum lengkap (< master aspek).
     *
     * @return Closure(Builder<Student>): void
     */
    private function unassessedScope(int $aspectTotal): Closure
    {
        return function (Builder $query) use ($aspectTotal): void {
            if ($aspectTotal <= 0) {
                $query->whereRaw('0 = 1');

                return;
            }

            $query->whereRaw(
                '(select count(*) from evaluations where evaluations.student_id = students.id and evaluations.score is not null) < ?',
                [$aspectTotal]
            );
        };
    }

    /**
     * Kondisi kueri siswa yang penilaiannya sudah lengkap (>= master aspek).
     *
     * @return Closure(Builder<Student>): void
     */
    private function assessedScope(int $aspectTotal): Closure
    {
        return function (Builder $query) use ($aspectTotal): void {
            if ($aspectTotal <= 0) {
                return;
            }

            $query->whereRaw(
                '(select count(*) from evaluations where evaluations.student_id = students.id and evaluations.score is not null) >= ?',
                [$aspectTotal]
            );
        };
    }

    /**
     * Rekap nilai satu siswa (aspek teknis & non-teknis + grade).
     */
    public function show(Request $request, Student $student): Response
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($this->scopedStudents($user)->whereKey($student->id)->exists(), 403);

        $aspects = AspekProduktif::query()
            ->orderBy('no')
            ->orderBy('id')
            ->get(['id', 'category', 'no', 'kemampuan']);

        $scores = $student->evaluations()->get(['aspek_produktif_id', 'score', 'technical_label'])->keyBy('aspek_produktif_id');

        $rows = fn (string $category): array => $aspects
            ->where('category', $category)
            ->when($category === AspekProduktif::CATEGORY_TEKNIS, fn ($query) => $query->take(5))
            ->values()
            ->map(function (AspekProduktif $aspek) use ($scores): array {
                $evaluation = $scores->get($aspek->id);
                $score = $evaluation?->score === null ? null : (int) $evaluation->score;

                return [
                    'id' => $aspek->id,
                    'no' => $aspek->no,
                    'kemampuan' => $aspek->kemampuan,
                    'label' => $evaluation?->technical_label,
                    'score' => $score,
                    'grade' => Evaluation::gradeFor($score),
                    'qualification' => Evaluation::qualificationFor($score),
                ];
            })
            ->all();

        return Inertia::render('assessments/show', [
            'student' => [
                'id' => $student->id,
                'name' => $student->name,
                'nis' => $student->nis,
                'class' => $student->classes?->name,
                'industry' => $student->industries?->name,
            ],
            'teknis' => $rows(AspekProduktif::CATEGORY_TEKNIS),
            'nonTeknis' => $rows(AspekProduktif::CATEGORY_NON_TEKNIS),
            'can' => [
                'teknis' => $user->hasRole('pembimbing'),
                'nonTeknis' => $user->hasRole('pembimbing'),
            ],
            'existingSignatureUrl' => $user->signature_path
                ? Storage::disk('public')->url($user->signature_path)
                : null,
            'pembimbingSignatureUrl' => $this->resolvePembimbingSignatureUrl($student),
        ]);
    }

    private function resolvePembimbingSignatureUrl(Student $student): ?string
    {
        if (! $student->industry_id) {
            return null;
        }

        $path = User::query()
            ->whereNotNull('signature_path')
            ->whereHas('pembimbing', fn ($q) => $q->where('industry_id', $student->industry_id))
            ->value('signature_path');

        return $path ? Storage::disk('public')->url($path) : null;
    }

    /**
     * Simpan nilai siswa. Hanya pembimbing industri yang dapat mengisi nilai teknis & non-teknis
     * (route di-gate `role:pembimbing`).
     */
    public function update(AssessmentRequest $request, Student $student): RedirectResponse
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->hasRole('pembimbing'), 403);
        abort_unless($this->scopedStudents($user)->whereKey($student->id)->exists(), 403);

        $allowedAspects = AspekProduktif::query()
            ->get(['id', 'category'])
            ->keyBy('id');

        /** @var array<int|string, int|null> $scores */
        $scores = $request->validated()['scores'] ?? [];
        $labels = $request->validated()['labels'] ?? [];

        foreach ($scores as $aspekId => $score) {
            $aspek = $allowedAspects->get((int) $aspekId);
            if (! $aspek) {
                continue;
            }

            $isTeknis = $aspek->category === AspekProduktif::CATEGORY_TEKNIS;

            // Nilai kosong (null setelah ConvertEmptyStringsToNull) menghapus skor.
            if ($score === null && (! $isTeknis || blank($labels[$aspekId] ?? null))) {
                Evaluation::query()
                    ->where('student_id', $student->id)
                    ->where('aspek_produktif_id', (int) $aspekId)
                    ->delete();

                continue;
            }

            Evaluation::query()->updateOrCreate(
                ['student_id' => $student->id, 'aspek_produktif_id' => (int) $aspekId],
                [
                    'score' => $score === null ? null : (int) $score,
                    'technical_label' => $isTeknis ? ($labels[$aspekId] ?? null) : null,
                ],
            );
        }

        $this->storePembimbingSignature($request, $user);

        return back()->with('success', 'Nilai dan tanda tangan berhasil disimpan.');
    }

    /**
     * Simpan gambar PNG tanda tangan pembimbing industri (dari canvas atau upload file).
     */
    private function storePembimbingSignature(AssessmentRequest $request, User $user): void
    {
        if ($request->boolean('use_existing_signature') && $user->signature_path) {
            return;
        }

        $newPath = null;

        if ($request->hasFile('signature_file')) {
            $newPath = $request->file('signature_file')->store('signatures/pembimbing', 'public');
        } elseif (filled($request->input('signature_data'))) {
            $dataUrl = (string) $request->input('signature_data');
            if (preg_match('/^data:image\/png;base64,(.+)$/', $dataUrl, $matches)) {
                $binary = base64_decode($matches[1], true);
                if ($binary !== false) {
                    $filename = 'signatures/pembimbing/'.$user->id.'-'.Str::uuid().'.png';
                    Storage::disk('public')->put($filename, $binary);
                    $newPath = $filename;
                }
            }
        }

        if ($newPath !== null) {
            if ($user->signature_path && Storage::disk('public')->exists($user->signature_path)) {
                Storage::disk('public')->delete($user->signature_path);
            }

            $user->forceFill(['signature_path' => $newPath])->save();
        }
    }
}
