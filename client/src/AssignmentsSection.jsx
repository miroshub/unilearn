import { Fragment, useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { callApi } from './api.js';
import { MyWork } from './Submissions.jsx';
import GradeBook from './GradeBook.jsx';
import { ExamEditor, ExamPaper } from './Exam.jsx';

// assignments and exams of one course with a grade book for each one
function AssignmentsSection({ course, me }) {
  const { getToken } = useAuth();
  const [assignments, setAssignments] = useState([]);
  const [message, setMessage] = useState(null);
  // the assignment that is open and whether it shows grades questions or the exam paper
  const [open, setOpen] = useState(null);
  const isStaff = me.role === 'instructor' || me.role === 'admin';
  const address = `/api/courses/${course.id}/assignments`;

  // load the assignments
  const loadAssignments = useCallback(async () => {
    setAssignments(await callApi(getToken, address));
  }, [getToken, address]);

  useEffect(() => {
    loadAssignments().catch((err) => setMessage({ type: 'danger', text: err.message }));
  }, [loadAssignments]);

  // open a panel under an assignment or close it if it is already open
  function togglePanel(assignmentId, view) {
    const isOpen = open && open.id === assignmentId && open.view === view;
    setOpen(isOpen ? null : { id: assignmentId, view });
  }

  // close the exam paper and reload so the new status shows
  function closePaper() {
    setOpen(null);
    loadAssignments().catch((err) => setMessage({ type: 'danger', text: err.message }));
  }

  // send the new assignment and reload the list
  async function createAssignment(event) {
    event.preventDefault();
    const form = event.target;
    const fields = Object.fromEntries(new FormData(form));
    setMessage(null);
    try {
      await callApi(getToken, address, 'POST', {
        title: fields.title,
        type: fields.type,
        // send the deadline as an exact time
        dueAt: new Date(fields.dueAt).toISOString(),
        maxScore: Number(fields.maxScore),
      });
      form.reset();
      setMessage({ type: 'success', text: `"${fields.title}" added.` });
      await loadAssignments();
    } catch (err) {
      setMessage({ type: 'danger', text: err.message });
    }
  }

  return (
    <div className="mt-4">
      <h3 className="h6">Assignments and exams</h3>
      {message && <div className={`alert alert-${message.type} py-2`}>{message.text}</div>}

      {/* only instructors see this form but the server checks again anyway */}
      {me.role === 'instructor' && (
        <form className="row g-2 mb-3" onSubmit={createAssignment}>
          <div className="col-md-4">
            <input className="form-control form-control-sm" name="title" placeholder="Title" required maxLength={200} />
          </div>
          <div className="col-md-2">
            <select className="form-select form-select-sm" name="type" defaultValue="assignment">
              <option value="assignment">Assignment</option>
              <option value="exam">Exam</option>
            </select>
          </div>
          <div className="col-md-3">
            <input className="form-control form-control-sm" name="dueAt" type="datetime-local" required title="Deadline (assignment) or start time (exam)" />
          </div>
          <div className="col-md-1">
            <input className="form-control form-control-sm" name="maxScore" type="number" min={1} max={1000} placeholder="Max" required />
          </div>
          <div className="col-md-2">
            <button className="btn btn-sm btn-primary w-100" type="submit">Add</button>
          </div>
        </form>
      )}

      {assignments.length === 0 ? <p className="text-muted small">Nothing yet.</p> : (
        <table className="table table-sm">
          <thead>
            <tr><th>Title</th><th>Type</th><th>Due</th><th>Max score</th><th>{me.role === 'student' ? 'My work' : ''}</th></tr>
          </thead>
          <tbody>
            {/* react shows titles as plain text so scripts cannot run */}
            {assignments.map((assignment) => (
              <Fragment key={assignment.id}>
                <tr>
                  <td>{assignment.title}</td>
                  <td>
                    <span className={`badge ${assignment.type === 'exam' ? 'bg-warning text-dark' : 'bg-info text-dark'}`}>{assignment.type}</span>
                    {assignment.durationMinutes && <small className="d-block text-muted">online</small>}
                  </td>
                  <td>
                    {new Date(assignment.dueAt).toLocaleString()}
                    {assignment.endsAt && <small className="d-block text-muted">until {new Date(assignment.endsAt).toLocaleString()}</small>}
                  </td>
                  <td>{assignment.maxScore}</td>
                  <td>
                    {me.role === 'student' && (
                      <MyWork courseId={course.id} assignment={assignment} onChange={loadAssignments}
                        onTakeExam={() => setOpen({ id: assignment.id, view: 'paper' })} />
                    )}
                    {isStaff && (
                      <button className="btn btn-sm btn-outline-secondary" onClick={() => togglePanel(assignment.id, 'grades')}>
                        {open?.id === assignment.id && open.view === 'grades' ? 'Hide grades' : 'Grades'}
                      </button>
                    )}
                    {/* only the instructor sets exam questions and the server checks again */}
                    {me.role === 'instructor' && assignment.type === 'exam' && (
                      <button className="btn btn-sm btn-outline-secondary ms-1" onClick={() => togglePanel(assignment.id, 'questions')}>
                        {open?.id === assignment.id && open.view === 'questions' ? 'Hide questions' : 'Questions'}
                      </button>
                    )}
                  </td>
                </tr>
                {open?.id === assignment.id && (
                  <tr>
                    <td colSpan={5}>
                      {open.view === 'grades' && <GradeBook courseId={course.id} assignment={assignment} me={me} />}
                      {open.view === 'questions' && <ExamEditor courseId={course.id} assignment={assignment} onSaved={loadAssignments} />}
                      {open.view === 'paper' && <ExamPaper courseId={course.id} assignment={assignment} onDone={closePaper} />}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default AssignmentsSection;
