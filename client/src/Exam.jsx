import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { callApi } from './api.js';

// a new question with four empty options
function blankQuestion() {
  return { text: '', options: ['', '', '', ''], correctIndex: 0 };
}

// the instructor sets the time limit and the questions of an online exam
export function ExamEditor({ courseId, assignment, onSaved }) {
  const { getToken } = useAuth();
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [questions, setQuestions] = useState(null);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState(null);
  const address = `/api/courses/${courseId}/assignments/${assignment.id}/exam/questions`;

  // load the saved questions
  useEffect(() => {
    callApi(getToken, address)
      .then((paper) => {
        setDurationMinutes(paper.durationMinutes ?? 30);
        setQuestions(paper.questions.length > 0 ? paper.questions : [blankQuestion()]);
        setLocked(paper.locked);
      })
      .catch((err) => setMessage({ type: 'danger', text: err.message }));
  }, [getToken, address]);

  // change some fields of one question
  function updateQuestion(questionIndex, changes) {
    setQuestions(questions.map((question, index) => (index === questionIndex ? { ...question, ...changes } : question)));
  }

  // change the text of one option
  function updateOption(questionIndex, optionIndex, text) {
    const options = questions[questionIndex].options.map((option, index) => (index === optionIndex ? text : option));
    updateQuestion(questionIndex, { options });
  }

  // remove one option and keep the correct answer on the same option
  function removeOption(questionIndex, optionIndex) {
    const question = questions[questionIndex];
    let correctIndex = question.correctIndex;
    if (optionIndex === correctIndex) {
      correctIndex = 0;
    } else if (optionIndex < correctIndex) {
      correctIndex -= 1;
    }
    updateQuestion(questionIndex, { options: question.options.filter((option, index) => index !== optionIndex), correctIndex });
  }

  // send the exam to the server
  async function save(event) {
    event.preventDefault();
    setMessage(null);
    try {
      const saved = await callApi(getToken, address, 'PUT', { durationMinutes: Number(durationMinutes), questions });
      setMessage({ type: 'success', text: `Saved ${saved.questionCount} questions with a ${saved.durationMinutes} minute time limit.` });
      await onSaved();
    } catch (err) {
      setMessage({ type: 'danger', text: err.message });
    }
  }

  if (!questions) {
    return message ? <div className="text-danger small">{message.text}</div> : <div className="small">Loading…</div>;
  }

  return (
    <form className="border rounded p-2" onSubmit={save}>
      {message && <div className={`alert alert-${message.type} py-1 small`}>{message.text}</div>}
      {/* the server refuses changes after the start anyway */}
      {locked && <div className="alert alert-secondary py-1 small">The exam has opened, so the questions are locked.</div>}
      <fieldset disabled={locked}>
        <label className="small d-block">
          Time limit in minutes. The exam opens at {new Date(assignment.dueAt).toLocaleString()} and closes after this time.
          <input className="form-control form-control-sm mt-1" style={{ width: '7rem' }} type="number" min={1} max={300} required
            value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} />
        </label>

        {questions.map((question, questionIndex) => (
          <div key={questionIndex} className="border-top mt-2 pt-2">
            <div className="d-flex gap-2 align-items-start">
              <strong className="small">Q{questionIndex + 1}</strong>
              <textarea className="form-control form-control-sm" rows={2} maxLength={1000} required placeholder="Question"
                value={question.text} onChange={(event) => updateQuestion(questionIndex, { text: event.target.value })} />
              <button className="btn btn-sm btn-outline-danger" type="button" disabled={questions.length === 1}
                onClick={() => setQuestions(questions.filter((item, index) => index !== questionIndex))}>Remove</button>
            </div>
            {question.options.map((option, optionIndex) => (
              <div key={optionIndex} className="d-flex gap-2 align-items-center mt-1 ms-4">
                <input className="form-check-input mt-0" type="radio" name={`correct-${questionIndex}`} title="Correct answer"
                  checked={question.correctIndex === optionIndex} onChange={() => updateQuestion(questionIndex, { correctIndex: optionIndex })} />
                <input className="form-control form-control-sm" maxLength={300} required placeholder={`Option ${optionIndex + 1}`}
                  value={option} onChange={(event) => updateOption(questionIndex, optionIndex, event.target.value)} />
                <button className="btn btn-sm btn-link text-danger" type="button" disabled={question.options.length <= 2}
                  onClick={() => removeOption(questionIndex, optionIndex)}>Remove</button>
              </div>
            ))}
            {question.options.length < 6 && (
              <button className="btn btn-sm btn-link ms-4" type="button"
                onClick={() => updateQuestion(questionIndex, { options: [...question.options, ''] })}>Add option</button>
            )}
          </div>
        ))}

        <div className="d-flex gap-2 mt-2">
          {questions.length < 50 && (
            <button className="btn btn-sm btn-outline-secondary" type="button" onClick={() => setQuestions([...questions, blankQuestion()])}>Add question</button>
          )}
          <button className="btn btn-sm btn-primary" type="submit">Save exam</button>
        </div>
        <small className="text-muted d-block mt-1">Pick the circle next to each correct answer. Students are never sent which one it is.</small>
      </fieldset>
    </form>
  );
}

// the student cell for an online exam
export function ExamStatus({ assignment, myScore, onTakeExam }) {
  const attempt = assignment.myExamAttempt;
  // the browser clock only picks what to show and the server checks the times again
  const now = new Date();
  const opensAt = new Date(assignment.dueAt);
  const endsAt = new Date(assignment.endsAt);

  if (myScore) {
    return myScore;
  }
  if (attempt && attempt.submittedAt) {
    return <small className="text-success">Handed in {new Date(attempt.submittedAt).toLocaleString()}. Your score shows here once your instructor saves it.</small>;
  }
  if (now < opensAt) {
    return <small className="text-muted">Online exam of {assignment.durationMinutes} minutes. Opens {opensAt.toLocaleString()}.</small>;
  }
  if (now > endsAt) {
    return <small className="text-muted">{attempt ? 'Not handed in.' : 'Missed.'} The exam closed {endsAt.toLocaleString()}.</small>;
  }
  return (
    <button className="btn btn-sm btn-warning" onClick={onTakeExam}>{attempt ? 'Continue exam' : 'Start exam'}</button>
  );
}

// the student answers the questions before the time runs out
export function ExamPaper({ courseId, assignment, onDone }) {
  const { getToken } = useAuth();
  const [questions, setQuestions] = useState(null);
  const [answers, setAnswers] = useState([]);
  // the end time on this computer worked out from the seconds the server sent
  const [endsAtHere, setEndsAtHere] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [handedIn, setHandedIn] = useState(false);
  const [message, setMessage] = useState(null);
  // stops a second hand in when the timer and the button fire together
  const sendingRef = useRef(false);
  const address = `/api/courses/${courseId}/assignments/${assignment.id}/exam`;
  const secondsLeft = endsAtHere === null ? null : Math.max(0, Math.ceil((endsAtHere - now) / 1000));

  // open the paper and start the clock
  useEffect(() => {
    callApi(getToken, `${address}/start`, 'POST')
      .then((paper) => {
        setQuestions(paper.questions);
        setAnswers(paper.questions.map(() => null));
        setEndsAtHere(Date.now() + paper.secondsLeft * 1000);
      })
      .catch((err) => setMessage(err.message));
  }, [getToken, address]);

  // tick once a second
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // send the answers once
  async function handIn() {
    if (sendingRef.current) {
      return;
    }
    sendingRef.current = true;
    setMessage(null);
    try {
      await callApi(getToken, `${address}/submit`, 'POST', { answers });
      setHandedIn(true);
    } catch (err) {
      setMessage(err.message);
      sendingRef.current = false;
    }
  }

  // hand in by itself when the time is up
  useEffect(() => {
    if (secondsLeft === 0 && !handedIn) {
      handIn();
    }
  }, [secondsLeft]);

  // ask before handing in early
  function confirmHandIn(event) {
    event.preventDefault();
    if (window.confirm('Hand in now? You cannot change your answers afterwards.')) {
      handIn();
    }
  }

  if (handedIn) {
    return (
      <div className="alert alert-success py-2 mb-0">
        Handed in. Your score shows once your instructor saves it.
        <button className="btn btn-sm btn-link" onClick={onDone}>Close</button>
      </div>
    );
  }
  if (!questions) {
    return message
      ? <div className="alert alert-danger py-2 mb-0">{message} <button className="btn btn-sm btn-link" onClick={onDone}>Close</button></div>
      : <div className="small">Opening the exam…</div>;
  }

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, '0');
  const answeredCount = answers.filter((answer) => answer !== null).length;

  return (
    <form className="border rounded p-2" onSubmit={confirmHandIn}>
      <div className="d-flex justify-content-between align-items-center sticky-top bg-body py-1">
        <strong>{assignment.title}</strong>
        <span className={`badge ${secondsLeft < 60 ? 'bg-danger' : 'bg-secondary'}`}>Time left {minutes}:{seconds}</span>
      </div>
      {message && <div className="alert alert-danger py-1 small">{message}</div>}
      {/* react shows questions as plain text so scripts cannot run */}
      {questions.map((question, questionIndex) => (
        <fieldset key={questionIndex} className="mt-2">
          <legend className="fs-6"><strong>{questionIndex + 1}.</strong> {question.text}</legend>
          {question.options.map((option, optionIndex) => (
            <div className="form-check" key={optionIndex}>
              <input className="form-check-input" type="radio" id={`q${questionIndex}o${optionIndex}`} name={`q${questionIndex}`}
                checked={answers[questionIndex] === optionIndex}
                onChange={() => setAnswers(answers.map((answer, index) => (index === questionIndex ? optionIndex : answer)))} />
              <label className="form-check-label" htmlFor={`q${questionIndex}o${optionIndex}`}>{option}</label>
            </div>
          ))}
        </fieldset>
      ))}
      <button className="btn btn-sm btn-primary mt-2" type="submit">Hand in</button>
      <small className="text-muted ms-2">{answeredCount} of {questions.length} answered. It hands in by itself when the time is up.</small>
    </form>
  );
}
