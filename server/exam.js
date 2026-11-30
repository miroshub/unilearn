// rules for online exams with multiple choice questions

// extra time for the network when the time runs out
const SUBMIT_GRACE_MS = 30 * 1000;

// the time the exam closes for everyone
function examEndsAt(assignment) {
  return new Date(assignment.dueAt.getTime() + assignment.durationMinutes * 60 * 1000);
}

// true if the exam is taken online and not entered by hand
function isOnlineExam(assignment) {
  return assignment.type === 'exam' && Boolean(assignment.durationMinutes);
}

// true if the value is an object with exactly these field names
function hasExactFields(value, names) {
  const isPlainObject = value !== null && typeof value === 'object' && !Array.isArray(value);
  return isPlainObject && Object.keys(value).sort().join() === [...names].sort().join();
}

// true if the text is not empty and not too long
function isShortText(text, maxLength) {
  return typeof text === 'string' && text.trim().length > 0 && text.length <= maxLength;
}

// a clean copy of the questions or null if anything is wrong
function cleanQuestions(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 50) {
    return null;
  }
  const questions = [];
  for (const item of input) {
    // unknown fields are refused
    if (!hasExactFields(item, ['text', 'options', 'correctIndex'])) {
      return null;
    }
    const { text, options, correctIndex } = item;
    if (!isShortText(text, 1000)) {
      return null;
    }
    if (!Array.isArray(options) || options.length < 2 || options.length > 6
      || !options.every((option) => isShortText(option, 300))) {
      return null;
    }
    // the correct answer must point at one of the options
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      return null;
    }
    questions.push({ text: text.trim(), options: options.map((option) => option.trim()), correctIndex });
  }
  return questions;
}

// the questions without the correct answers so students never receive them
function questionsForStudent(questions) {
  return questions.map((question) => ({ text: question.text, options: question.options }));
}

// true if there is one answer per question and each is empty or one of the options
function areAnswersValid(answers, questions) {
  return Array.isArray(answers) && answers.length === questions.length
    && answers.every((answer, index) => answer === null
      || (Number.isInteger(answer) && answer >= 0 && answer < questions[index].options.length));
}

// the score out of the max score rounded to two decimals
function markAnswers(answers, questions, maxScore) {
  const correctCount = questions.filter((question, index) => answers[index] === question.correctIndex).length;
  return Math.round((correctCount / questions.length) * maxScore * 100) / 100;
}

module.exports = {
  SUBMIT_GRACE_MS,
  examEndsAt,
  isOnlineExam,
  cleanQuestions,
  questionsForStudent,
  areAnswersValid,
  markAnswers,
};
