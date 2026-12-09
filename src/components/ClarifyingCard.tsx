"use client";

import React, { useState } from "react";
import { CheckIcon, ChevronDownIcon } from "@/components/Icons";
import type { ClarifyingAnswer, ClarifyingQuestion } from "@/types/planner";

interface ClarifyingCardProps {
  questions: ClarifyingQuestion[];
  disabled?: boolean;
  hasPrdAlready?: boolean;
  onSubmit: (answers: ClarifyingAnswer[], extraInstruction: string) => void;
}

export function ClarifyingCard({
  questions,
  disabled = false,
  hasPrdAlready = false,
  onSubmit,
}: ClarifyingCardProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<string, string[]>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [summaryOpen, setSummaryOpen] = useState(false);

  if (questions.length === 0) return null;

  if (hasPrdAlready) {
    return (
      <div className="mt-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <button
          type="button"
          onClick={() => setSummaryOpen((v) => !v)}
          aria-expanded={summaryOpen}
          className="w-full flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] min-h-[34px]"
        >
          <span>{questions.length} pertanyaan klarifikasi selesai</span>
          <ChevronDownIcon
            className={`w-3.5 h-3.5 transition-transform ${
              summaryOpen ? "rotate-180" : "rotate-0"
            }`}
          />
        </button>

        {summaryOpen && (
          <ul className="mt-2 pt-2 border-t border-[var(--border-subtle)] space-y-1.5 text-xs text-[var(--text-muted)]">
            {questions.map((q, idx) => (
              <li key={q.id}>
                {idx + 1}. {q.question}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const safeIndex = Math.min(stepIndex, questions.length - 1);
  const currentQ = questions[safeIndex];
  const chosen = selectedMap[currentQ.id] || [];
  const isLastStep = safeIndex === questions.length - 1;
  const progressPct = Math.round(((safeIndex + 1) / questions.length) * 100);

  const toggleOption = (q: ClarifyingQuestion, optionLabel: string) => {
    setSelectedMap((prev) => {
      const current = prev[q.id] || [];
      if (q.allowMultiple) {
        const exists = current.includes(optionLabel);
        return {
          ...prev,
          [q.id]: exists
            ? current.filter((item) => item !== optionLabel)
            : [...current, optionLabel],
        };
      }
      return {
        ...prev,
        [q.id]: [optionLabel],
      };
    });
  };

  const buildAnswersPayload = (): ClarifyingAnswer[] =>
    questions.map((q) => {
      const selected = selectedMap[q.id] || [];
      const fallbackOpt =
        q.options.find((o) => o.recommended) || q.options[0];
      const finalSelected =
        selected.length === 0 && !notesMap[q.id]?.trim() && fallbackOpt
          ? [fallbackOpt.label]
          : selected;
      return {
        questionId: q.id,
        question: q.question,
        selectedLabels: finalSelected,
        customNote: notesMap[q.id]?.trim() || undefined,
      };
    });

  const handleNextOrSubmit = (skipCurrent = false) => {
    if (skipCurrent && (selectedMap[currentQ.id] || []).length === 0) {
      const rec =
        currentQ.options.find((o) => o.recommended) || currentQ.options[0];
      if (rec) {
        setSelectedMap((prev) => ({
          ...prev,
          [currentQ.id]: [rec.label],
        }));
      }
    }

    if (!isLastStep) {
      setStepIndex((prev) => Math.min(prev + 1, questions.length - 1));
      return;
    }

    onSubmit(buildAnswersPayload(), "");
  };

  return (
    <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-3.5">
      {/* Stepper Header */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
          <span>
            Pertanyaan {safeIndex + 1} dari {questions.length}
          </span>
          {currentQ.allowMultiple && <span>Pilih satu atau lebih</span>}
        </div>
        <div className="w-full h-1 rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Question & Options */}
      <fieldset className="space-y-2.5">
        <legend className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
          {currentQ.question}
        </legend>

        <div className="space-y-1.5">
          {currentQ.options.map((opt) => {
            const active = chosen.includes(opt.label);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => toggleOption(currentQ, opt.label)}
                aria-pressed={active}
                className={`w-full text-left px-3 py-2 min-h-[40px] rounded-md border transition-colors flex items-start gap-2.5 ${
                  active
                    ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 shrink-0 flex items-center justify-center border ${
                    currentQ.allowMultiple ? "rounded" : "rounded-full"
                  } ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "border-[var(--border-strong)]"
                  }`}
                  aria-hidden="true"
                >
                  {active && <CheckIcon className="w-3 h-3" />}
                </span>

                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                      {opt.label}
                    </span>
                    {opt.recommended && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)]">
                        Rekomendasi
                      </span>
                    )}
                  </span>
                  {opt.description && (
                    <span className="block text-xs text-[var(--text-muted)]">
                      {opt.description}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div>
          <label htmlFor={`note-${currentQ.id}`} className="sr-only">
            Jawaban atau catatan sendiri
          </label>
          <input
            id={`note-${currentQ.id}`}
            type="text"
            disabled={disabled}
            value={notesMap[currentQ.id] || ""}
            onChange={(e) =>
              setNotesMap((prev) => ({
                ...prev,
                [currentQ.id]: e.target.value,
              }))
            }
            placeholder="Atau tulis jawabanmu sendiri (opsional)..."
            className="w-full min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </fieldset>

      {/* Stepper Footer */}
      <div className="sticky bottom-0 bg-[var(--bg-canvas)] flex items-center justify-between gap-2 pt-2 pb-1 border-t border-[var(--border-subtle)]">
        <div>
          {safeIndex > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              className="min-h-[38px] px-3 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
            >
              Kembali
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleNextOrSubmit(true)}
            className="min-h-[38px] px-3 rounded-md text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Lewati
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleNextOrSubmit(false)}
            className="min-h-[38px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {disabled
              ? "Menyusun PRD..."
              : isLastStep
              ? "Susun PRD"
              : "Lanjut"}
          </button>
        </div>
      </div>
    </div>
  );
}
