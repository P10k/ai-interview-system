const backendURL = "http://localhost:5000";

let questions = [];
let answers = {};
let currentQuestionIndex = 0;
let uploadedResumeFile = "";
let parsedResumeData = null;
let invalidResponseCount = 0; 
let offTopicCount = 0;
let skipCount = 0;

// Audio variables
let mediaRecorder;
let audioChunks = [];

// On page load, reset everything
window.onload = () => {
  hideAllSections();
  document.getElementById("uploadJobSection").style.display = "block";
  document.getElementById("resumeFile").value = "";
  document.getElementById("jobProfile").value = "";
};

// Show file name when a file is selected
document.getElementById("resumeFile").addEventListener("change", function() {
  const fileNameDisplay = document.getElementById("selectedFileName");
  if (this.files && this.files.length > 0) {
    fileNameDisplay.textContent = `Selected file: ${this.files[0].name}`;
  } else {
    fileNameDisplay.textContent = "";
  }
});

function showSpinner() {
  document.getElementById("loadingSpinner").style.display = "block";
}

function hideSpinner() {
  document.getElementById("loadingSpinner").style.display = "none";
}

// Custom Modern Alert Box
function showAlert(title, message) {
  const alertTitle = document.getElementById("alertTitle");
  const alertMessage = document.getElementById("alertMessage");
  const alertBox = document.getElementById("alertBox");
  const alertOverlay = document.getElementById("alertOverlay");

  alertTitle.textContent = title;
  alertMessage.textContent = message;
  alertBox.style.display = "block";
  alertOverlay.style.display = "block";
}

function closeAlert() {
  const alertBox = document.getElementById("alertBox");
  const alertOverlay = document.getElementById("alertOverlay");
  alertBox.style.display = "none";
  alertOverlay.style.display = "none";
}




function uploadAndProceed() {
  const fileInput = document.getElementById("resumeFile");
  const jobProfile = document.getElementById("jobProfile").value.trim();

  if (!fileInput.files.length) {
    showAlert("Error", "Please select a PDF file!");
    return;
  }
  if (!jobProfile) {
    showAlert("Error", "Please enter a job role!");
    return;
  }

  showSpinner();
  let formData = new FormData();
  formData.append("file", fileInput.files[0]);

  fetch(`${backendURL}/upload_resume`, {
    method: "POST",
    body: formData,
    mode: "cors",
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    if (data.parsed_data) {
      uploadedResumeFile = fileInput.files[0].name;
      parsedResumeData = data.parsed_data;
      document.getElementById("uploadStatus").textContent = "Upload successful!";
      hideAllSections();
      displayResume();
      document.getElementById("resumeSection").style.display = "block";
    } else {
      showAlert("Error", "Error processing resume!");
    }
  })
  .catch(err => {
    hideSpinner();
    showAlert("Error", "Error uploading resume!");
  });
}

function hideAllSections() {
  ["uploadJobSection", "resumeSection", "modeSelectionSection", "questionSection", "resultSection", "voiceQuestionSection"].forEach(sec => {
    document.getElementById(sec).style.display = "none";
  });
}

function displayResume() {
  if (!parsedResumeData) {
    showAlert("Error", "No resume data found. Please upload a resume first.");
    return;
  }
  document.getElementById("resumeName").textContent = parsedResumeData.Name || "Not Found";
  document.getElementById("resumeEmail").textContent = parsedResumeData.Email || "Not Found";
  document.getElementById("resumePhone").textContent = parsedResumeData.Phone || "Not Found";
  document.getElementById("resumeLinkedIn").textContent = parsedResumeData.LinkedIn || "Not Found";
  document.getElementById("resumeLinkedIn").href = parsedResumeData.LinkedIn || "#";
  document.getElementById("resumeGitHub").textContent = parsedResumeData.GitHub || "Not Found";
  document.getElementById("resumeGitHub").href = parsedResumeData.GitHub || "#";

  const educationList = document.getElementById("educationList");
  educationList.innerHTML = parsedResumeData.Education 
    ? parsedResumeData.Education.map(ed => `<li>${ed.Degree}, ${ed.Institution} (${ed.Year})</li>`).join('')
    : "<li>Not Available</li>";

  const experienceList = document.getElementById("experienceList");
  experienceList.innerHTML = parsedResumeData.Experience 
    ? parsedResumeData.Experience.map(exp => `<li><strong>${exp.JobTitle}</strong> at ${exp.Company} (${exp.Duration})<br>${exp.Responsibilities}</li>`).join('')
    : "<li>Not Available</li>";

  if (Array.isArray(parsedResumeData.Skills)) {
    document.getElementById("resumeSkills").textContent = parsedResumeData.Skills.join(", ");
  } else {
    document.getElementById("resumeSkills").textContent = parsedResumeData.Skills || "Not Available";
  }

  const projectsList = document.getElementById("projectsList");
  projectsList.innerHTML = parsedResumeData.Projects 
    ? parsedResumeData.Projects.map(proj => `<li><strong>${proj.Title}</strong>: ${proj.Description}<br>Tech Used: ${proj.Technologies}</li>`).join('')
    : "<li>Not Available</li>";

  const certificationsList = document.getElementById("certificationsList");
  certificationsList.innerHTML = parsedResumeData.Certifications 
    ? parsedResumeData.Certifications.map(cert => `<li>${cert.Name} - ${cert.Issuer} (${cert.Year})</li>`).join('')
    : "<li>Not Available</li>";

  document.getElementById("resumeAchievements").textContent = parsedResumeData.Achievements || "Not Available";
  document.getElementById("resumeSummary").textContent = parsedResumeData.Summary || "Not Available";
}

// When Continue is clicked, show the Interview Mode Selection page
function continueToModeSelection() {
  hideAllSections();
  document.getElementById("modeSelectionSection").style.display = "block";
}

function startTextInterview() {
  hideAllSections();
  generateQuestions();
}

function startVoiceInterview() {
  currentQuestionIndex = 0;
  questions = ["Tell me about yourself"];
  answers = {};
  hideAllSections();
  document.getElementById("voiceQuestionSection").style.display = "block";
  speakQuestion(questions[currentQuestionIndex], currentQuestionIndex);
}

function generateQuestions() {
  const jobProfile = document.getElementById("jobProfile").value;
  showSpinner();
  questions = ["Tell me about yourself."];
  currentQuestionIndex = 0;
  answers = {};
  hideAllSections();
  document.getElementById("questionSection").style.display = "block";
  displayQuestion();

  fetch(`${backendURL}/generate_questions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ job_profile: jobProfile, resume_file: uploadedResumeFile }),
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    if (data.questions) {
      data.questions.forEach(q => {
        if (!questions.includes(q.trim())) {
          questions.push(q.trim());
        }
      });
      displayQuestion();
    } else {
      showAlert("Error", "Error generating questions!");
    }
  })
  .catch(() => {
    hideSpinner();
    showAlert("Error", "Error generating questions!");
  });
}

function displayQuestion() {
  if (currentQuestionIndex < questions.length) {
    document.getElementById("currentQuestion").textContent = `${currentQuestionIndex + 1}. ${questions[currentQuestionIndex]}`;
    document.getElementById("answerInput").value = "";
    document.getElementById("skipQuestionBtn").style.display = currentQuestionIndex === 0 ? "none" : "inline-block";
    document.getElementById("nextQuestionBtn").style.display = "inline-block";
    document.getElementById("submitAnswersBtn").style.display = "none";
  } else {
    document.getElementById("skipQuestionBtn").style.display = "none";
    document.getElementById("nextQuestionBtn").style.display = "none";
    document.getElementById("submitAnswersBtn").style.display = "inline-block";
  }
}

function skipQuestion() {
  skipCount++;
  if (skipCount >= 5) {
    terminateInterview();
    return;
  }
  showAlert("Error", `You have skipped ${skipCount} questions. If you skip ${5 - skipCount} more, the interview will terminate.`);
  showSpinner();
  let introAnswer = answers[0]?.answer || "No introduction provided";
  fetch(`${backendURL}/generate_questions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      job_profile: document.getElementById("jobProfile").value,
      resume_file: uploadedResumeFile,
      previous_answers: Object.values(answers),
      skipped_question: true,
      intro_answer: introAnswer
    }),
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    if (data.questions && data.questions.length > 0) {
      questions.push(data.questions[0]);
      currentQuestionIndex++;
      displayQuestion();
    } else {
      document.getElementById("skipQuestionBtn").style.display = "none";
      document.getElementById("nextQuestionBtn").style.display = "none";
      document.getElementById("submitAnswersBtn").style.display = "inline-block";
    }
  })
  .catch(() => {
    hideSpinner();
    showAlert("Error", "Error fetching next question!");
  });
}

function nextQuestion() {
  const answer = document.getElementById("answerInput").value.trim();
  // Check if the first question (Tell me about yourself) is empty
  if (currentQuestionIndex === 0 && (!answer || answer.length < 5)) {
    showAlert("Mandatory Question", "Please provide a meaningful answer for the first question: 'Tell me about yourself'.");
    return;
  }


  answers[currentQuestionIndex] = { 
    question: questions[currentQuestionIndex], 
    answer: answer 
  };
  showSpinner();
  if (questions.length >= 12) {
    hideSpinner();
    document.getElementById("nextQuestionBtn").style.display = "none";
    document.getElementById("submitAnswersBtn").style.display = "inline-block";
    return;
  }
  fetch(`${backendURL}/generate_questions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      job_profile: document.getElementById("jobProfile").value,
      resume_file: uploadedResumeFile,
      previous_answers: Object.values(answers)
    }),
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    if (data.questions && data.questions.length > 0) {
      if (questions.length < 12) {
        questions.push(data.questions[0]); 
        currentQuestionIndex++;
        displayQuestion();
      } 
    } 
    if (questions.length >= 12) {
      document.getElementById("nextQuestionBtn").style.display = "none";
      document.getElementById("submitAnswersBtn").style.display = "inline-block";
    }
  })
  .catch(() => {
    hideSpinner();
    showAlert("Error", "Error fetching next question!");
  });
}

function submitAnswers() {
  answers[currentQuestionIndex] = document.getElementById("answerInput").value;
  showSpinner();
  fetch(`${backendURL}/evaluate_answers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answers }),
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    hideAllSections();
    document.getElementById("resultSection").style.display = "block";
    document.getElementById("score").textContent = `${data.score} / ${data.max_score}`;
    const feedbackList = document.getElementById("feedbackList");
    feedbackList.innerHTML = "";
    let feedbackArray = [];
    if (Array.isArray(data.feedback)) {
      feedbackArray = data.feedback;
    } else if (typeof data.feedback === "string") {
      feedbackArray = [data.feedback];
    }
    if (feedbackArray.length > 0) {
      feedbackArray.forEach(point => {
        const li = document.createElement("li");
        li.textContent = point;
        feedbackList.appendChild(li);
      });
    } else {
      feedbackList.innerHTML = "<li>No feedback provided.</li>";
    }
  })
  .catch(() => {
    hideSpinner();
    showAlert("Error", "Error evaluating answers!");
  });
}

function backToUpload() {
  hideAllSections();
  questions = [];
  answers = {};
  currentQuestionIndex = 0;
  uploadedResumeFile = "";
  parsedResumeData = null;
  document.getElementById("resumeFile").value = "";
  document.getElementById("jobProfile").value = "";
  document.getElementById("uploadStatus").textContent = "";
  document.getElementById("uploadJobSection").style.display = "block";
}

function terminateInterview() {
  hideAllSections();
  document.getElementById("resultSection").style.display = "block";
  document.getElementById("score").textContent = "Interview Terminated";
  document.getElementById("feedbackList").innerHTML = "<li>You skipped or gave invalid responses too many times. Please be prepared and try again later.</li>";
  document.getElementById("nextQuestionBtn").style.display = "none";
  document.getElementById("submitAnswersBtn").style.display = "none";
  document.getElementById("nextVoiceQuestionBtn").style.display = "none";
  document.getElementById("submitVoiceAnswersBtn").style.display = "none";
}

function speakQuestion(question, index) {
  const questionTextElement = document.getElementById("currentVoiceQuestion");
  questionTextElement.textContent = `Question ${index + 1}: `;
  const startRecordingBtn = document.querySelector("button[onclick='startRecording()']");
  const skipVoiceQuestionBtn = document.getElementById("skipVoiceQuestionBtn");
  const nextVoiceQuestionBtn = document.getElementById("nextVoiceQuestionBtn");
  if (startRecordingBtn) startRecordingBtn.disabled = true;
  if (skipVoiceQuestionBtn) skipVoiceQuestionBtn.disabled = true;
  if (nextVoiceQuestionBtn) nextVoiceQuestionBtn.disabled = true;
  let words = question.split(" ");
  let utterance = new SpeechSynthesisUtterance(question);
  let spokenIndex = 0;
  utterance.onboundary = function (event) {
    if (event.name === "word") {
      questionTextElement.textContent += words[spokenIndex] + " ";
      spokenIndex++;
    }
  };
  utterance.onend = function () {
    if (startRecordingBtn) startRecordingBtn.disabled = false;
    if (skipVoiceQuestionBtn) skipVoiceQuestionBtn.disabled = false;
    if (nextVoiceQuestionBtn) nextVoiceQuestionBtn.disabled = false;
  };
  speechSynthesis.speak(utterance);
}

let recognition;
let isRecording = false;
function initializeSpeechRecognition() {
  if (!("webkitSpeechRecognition" in window || "SpeechRecognition" in window)) {
    showAlert("Error", "Your browser does not support speech recognition.");
    return;
  }
  if (!recognition) {
    recognition = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = function () {
      isRecording = true;
      document.getElementById("recordingIndicator").textContent = "🎙️ Recording...";
    };
    recognition.onresult = function (event) {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript + " ";
      }
      document.getElementById("voiceAnswer").value = transcript.trim();
    };
    recognition.onerror = function (event) {
      if (event.error === "not-allowed") {
        showAlert("Error", "Microphone access is blocked. Please allow it in your browser settings.");
      }
    };
    recognition.onend = function () {
      isRecording = false;
      document.getElementById("recordingIndicator").textContent = "Recording stopped.";
    };
  }
}

function startRecording() {
  if (!recognition) {
    initializeSpeechRecognition();
  }
  if (!isRecording) {
    try {
      recognition.start();
      isRecording = true;
    } catch (error) {
      showAlert("Error", "Unable to start recording. Please check microphone permissions.");
    }
  }
}

function stopRecording() {
  if (recognition && isRecording) {
    recognition.stop();
    isRecording = false;
    document.getElementById("recordingIndicator").textContent = "Recording stopped.";
  }
}

function submitVoiceAnswers() {
  answers[currentQuestionIndex] = document.getElementById("voiceAnswer").value.trim();
  showSpinner();
  fetch(`${backendURL}/evaluate_answers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answers }),
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    hideAllSections();
    document.getElementById("resultSection").style.display = "block";
    document.getElementById("score").textContent = `${data.score} / ${data.max_score}`;
    const feedbackList = document.getElementById("feedbackList");
    feedbackList.innerHTML = "";
    let feedbackArray = [];
    if (Array.isArray(data.feedback)) {
      feedbackArray = data.feedback;
    } else if (typeof data.feedback === "string") {
      feedbackArray = [data.feedback];
    }
    if (feedbackArray.length > 0) {
      feedbackArray.forEach(point => {
        const li = document.createElement("li");
        li.textContent = point;
        feedbackList.appendChild(li);
      });
    } else {
      feedbackList.innerHTML = "<li>No feedback provided.</li>";
    }
  })
  .catch(() => {
    hideSpinner();
    showAlert("Error", "Error evaluating answers!");
  });
}

function isLowQuality(answer) {
  return answer.trim().length < 5; // Example: Mark answers with less than 5 chars as low quality
}

function nextVoiceQuestion() {
  const answer = document.getElementById("voiceAnswer").value.trim();
  if (currentQuestionIndex === 0 && (!answer || isLowQuality(answer))) {
    showAlert("Error", "Please provide a meaningful answer for the first question.");
    return;
  }
  answers[currentQuestionIndex] = { 
    question: questions[currentQuestionIndex], 
    answer: answer 
  };
  showSpinner();
  if (currentQuestionIndex >= 11) {
    hideSpinner();
    document.getElementById("nextVoiceQuestionBtn").style.display = "none";
    document.getElementById("submitVoiceAnswersBtn").style.display = "inline-block";
    return;
  }
  fetch(`${backendURL}/generate_questions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      job_profile: document.getElementById("jobProfile").value,
      resume_file: uploadedResumeFile,
      previous_answers: Object.values(answers)
    }),
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    if (data.questions && data.questions.length > 0) {
      currentQuestionIndex++;
      questions[currentQuestionIndex] = data.questions[0];
      speakQuestion(questions[currentQuestionIndex], currentQuestionIndex);
      document.getElementById("voiceAnswer").value = "";
      if (currentQuestionIndex > 0) {
        document.getElementById("skipVoiceQuestionBtn").style.display = "inline-block";
      }
    }
  })
  .catch(() => {
    hideSpinner();
    showAlert("Error fetching next question!");
  });
}

function skipVoiceQuestion() {
  if (skipCount >= 5) {
    terminateInterview();
    return;
  }
  skipCount++;
  showAlert("Error", `You have skipped ${skipCount} questions. You can skip ${5 - skipCount} more.`);
  showSpinner();
  let introAnswer = answers[0]?.answer || "No introduction provided";
  fetch(`${backendURL}/generate_questions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      job_profile: document.getElementById("jobProfile").value,
      resume_file: uploadedResumeFile,
      previous_answers: Object.values(answers),
      skipped_question: true,
      intro_answer: introAnswer
    }),
  })
  .then(response => response.json())
  .then(data => {
    hideSpinner();
    if (data.questions && data.questions.length > 0 && currentQuestionIndex < 11) {
      currentQuestionIndex++;
      questions[currentQuestionIndex] = data.questions[0];
      speakQuestion(questions[currentQuestionIndex], currentQuestionIndex);
      document.getElementById("voiceAnswer").value = "";
      document.getElementById("nextVoiceQuestionBtn").style.display = "inline-block";
      document.getElementById("submitVoiceAnswersBtn").style.display = "none";
    } else if (currentQuestionIndex >= 11) {
      document.getElementById("nextVoiceQuestionBtn").style.display = "none";
      document.getElementById("submitVoiceAnswersBtn").style.display = "inline-block";
    }
  })
  .catch(() => {
    hideSpinner();
    showAlert("Error", "Error fetching next question!");
  });
}
