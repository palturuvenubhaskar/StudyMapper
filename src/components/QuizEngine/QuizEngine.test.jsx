import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QuizConfigurator, QuizQuestionInput, QuizResultSummary } from './QuizEngine';

describe('QuizEngine UI components', () => {
  it('switches exam presets and toggles question types cleanly', () => {
    const onPresetChange = vi.fn();
    const onToggleType = vi.fn();
    const onCountChange = vi.fn();

    render(
      <QuizConfigurator
        presetId="semester"
        onPresetChange={onPresetChange}
        selectedTypes={['mcq', 'short_answer']}
        onToggleType={onToggleType}
        questionCount={5}
        onCountChange={onCountChange}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /GATE \/ Technical CS/i }));
    expect(onPresetChange).toHaveBeenCalledWith(expect.objectContaining({ id: 'gate' }));

    fireEvent.click(screen.getByRole('button', { name: 'True / False' }));
    expect(onToggleType).toHaveBeenCalledWith('true_false');

    fireEvent.click(screen.getByRole('button', { name: '8' }));
    expect(onCountChange).toHaveBeenCalledWith(8);
  });

  it('renders Fill Blank and Free Response inputs and triggers missed-question flashcard conversion', () => {
    const onBlankChange = vi.fn();
    const onConvert = vi.fn();

    render(
      <div>
        <QuizQuestionInput
          index={0}
          question={{
            id: 'q-blank',
            type: 'fill_blank',
            question: 'Mutex stands for mutual ______.',
            answer: 'exclusion',
          }}
          value=""
          onChange={onBlankChange}
        />
        <QuizQuestionInput
          index={1}
          question={{
            id: 'q-free',
            type: 'free_response',
            question: 'Discuss deadlock prevention strategies.',
            answer: 'Break one of the four Coffman conditions.',
            marks: 5,
          }}
          value="Only allow locks."
          onChange={vi.fn()}
          gradedResult={{
            status: 'wrong',
            isCorrect: false,
            earnedMarks: 0,
            marks: 5,
            whyFeedback: 'Mention breaking hold-and-wait or circular wait.',
          }}
        />
        <QuizResultSummary
          gradedSummary={{
            preset: { label: 'Coding Interview' },
            earnedMarks: 1,
            totalMarks: 6,
            accuracyPct: 17,
            correctCount: 0,
            totalQuestions: 2,
            missedItems: [{ question: 'Discuss deadlock prevention strategies.' }],
          }}
          onConvertMissedToFlashcards={onConvert}
        />
      </div>
    );

    fireEvent.change(screen.getByLabelText(/Fill in the blank answer for question 1/i), {
      target: { value: 'exclusion' },
    });
    expect(onBlankChange).toHaveBeenCalledWith('exclusion');

    expect(screen.getByText(/Mention breaking hold-and-wait/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Turn missed questions into Flashcards/i }));
    expect(onConvert).toHaveBeenCalledTimes(1);
  });
});
