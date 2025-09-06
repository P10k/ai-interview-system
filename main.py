from flask import Flask, request, jsonify, send_file
import fitz  # PyMuPDF
from gtts import gTTS
import google.generativeai as genai
import json
import os
import re
import random
from flask_cors import CORS





# 🔹 Setup Flask App
app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})  # Allow all origins (for development)

# 🔹 Configure Gemini API
API_KEY = "AIzaSyBw_HKWWSGg0MqyYbgyVGh0Uj4zZ7H_J6Q"  # Replace with your actual API key
genai.configure(api_key=API_KEY)

# 🔹 Folders for Resume Handling
UPLOAD_FOLDER = "uploads"
PARSED_RESUME_FOLDER = "parsed_resumes"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(PARSED_RESUME_FOLDER, exist_ok=True)


# Directory to store generated speech files
AUDIO_FOLDER = "audio"
os.makedirs(AUDIO_FOLDER, exist_ok=True)


def generate_speech(text, filename):
    """Generate speech from text using gTTS and save as an MP3 file."""
    tts = gTTS(text=text, lang="en")
    file_path = os.path.join(AUDIO_FOLDER, filename)
    tts.save(file_path)
    return file_path


# 🔹 Function to Extract Text from PDF
def extract_text_from_pdf(pdf_path):
    """Extracts text from a PDF file."""
    doc = fitz.open(pdf_path)
    text = "\n".join(page.get_text("text") for page in doc)

    if not text.strip():
        raise ValueError(f"Error: No text found in '{pdf_path}'!")

    return text.strip()


# 🔹 Function to Generate JSON from Resume
def generate_json_from_resume(resume_text):
    """Sends resume text to Gemini API and extracts structured JSON."""
    prompt = f"""
    Extract the following details from the given resume text and return a structured JSON format:
    - Name
    - Email
    - Phone
    - LinkedIn
    - GitHub
    - Education (Degree, Institution, Year)
    - Experience (Job Title, Company, Duration, Responsibilities)
    - Skills
    - Projects (Title, Description, Technologies)
    - Certifications (Name, Issuer, Year)
    - Achievements
    - Summary

    Resume Text:
    {resume_text}

    Format the response as valid JSON.
    """

    model = genai.GenerativeModel("gemini-1.5-flash")

    try:
        response = model.generate_content(prompt)
        raw_text = response.text.strip()

        if not raw_text:
            raise ValueError("Error: Gemini API returned an empty response!")

        match = re.search(r'\{.*\}', raw_text, re.DOTALL)
        if match:
            json_data = match.group(0)
            return json.loads(json_data)
        else:
            raise ValueError("Error: Could not extract valid JSON from API response!")

    except json.JSONDecodeError:
        raise ValueError("Error: API response is not valid JSON!")
    except Exception as e:
        raise RuntimeError(f"API Request Failed: {e}")


# 🔹 Function to Select a Random Resume
def get_random_resume():
    files = [f for f in os.listdir(PARSED_RESUME_FOLDER) if f.endswith(".json")]
    if not files:
        return None, "No resumes available!"
    random_file = random.choice(files)
    file_path = os.path.join(PARSED_RESUME_FOLDER, random_file)
    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f), None


# 🔹 Function to Generate Questions Dynamically
def generate_questions(resume_data, job_profile, previous_answers=None, skipped_question=False, intro_answer=""):
    """Dynamically generates interview questions based on previous answers or job profile if skipped."""

    if previous_answers is None:
        previous_answers = []

    last_answer = previous_answers[-1]["answer"] if previous_answers and not skipped_question else intro_answer
    model = genai.GenerativeModel("gemini-1.5-flash")

    def score_question(question):
        """Scores a question using Gemini with safe JSON parsing."""
        prompt = f"""
        You are a professional interviewer evaluating an interview question.

        The candidate's job profile: "{job_profile}"
        The candidate's resume details: {json.dumps(resume_data, indent=2)}

        Question to evaluate: "{question}"

        Rate this question on the following 3 criteria (1 to 10):
        - Clarity
        - Relevance to resume
        - Relevance to job profile

        Return only JSON in the format:
        {{
          "clarity": 8,
          "resume_relevance": 9,
          "job_profile_relevance": 8,
          "overall_score": 8.3
        }}
        """

        try:
            response = model.generate_content(prompt)
            raw = response.text.strip()

            # 🔧 Strip triple backticks if present
            if raw.startswith("```"):
                raw = raw.strip("`").strip("json").strip()

            return json.loads(raw), None

        except json.JSONDecodeError:
            print(f"❌ Invalid JSON from model:\n{raw}")
            return None, "Scoring model did not return valid JSON."
        except Exception as e:
            return None, f"Error scoring question: {e}"

    max_attempts = 3
    for _ in range(max_attempts):
        prompt = f"""
        You are an interviewer for the job profile '{job_profile}'.
        The candidate's resume details are:

        {json.dumps(resume_data, indent=2)}

        Previous Answers:
        {json.dumps(previous_answers, indent=2)}

        The last response provided was: "{last_answer}"
s
        **Important:**
        - If the user skipped the last question, generate the next question using the resume details or job profile.
        - Ensure the new question is **not a duplicate** of previous ones.

        Provide **ONLY the next question**, no explanations, headers, or numbering.
        """

        try:
            response = model.generate_content(prompt)
            next_question = response.text.strip()

            # Check for duplicate or empty
            if not next_question or any(qa["question"] == next_question for qa in previous_answers):
                print("❌ Duplicate or empty question. Retrying...")
                continue

            # Score the question
            score, err = score_question(next_question)
            if err:
                print(err)
                return None, err

            if score["overall_score"] < 7:
                print(f"❌ Question rejected (score: {score['overall_score']}). Retrying...")
                continue

            print(f"✅ Valid question (score: {score['overall_score']})")
            return [next_question], None

        except Exception as e:
            return None, f"Error generating question: {e}"

    return None, "⚠️ Failed to generate a valid question after multiple attempts."




# 🔹 API Route to Upload and Parse Resume
@app.route("/upload_resume", methods=["POST"])
def upload_resume():
    """API to upload a resume PDF, parse it, and return JSON."""
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded!"}), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({"error": "No selected file!"}), 400

    if not file.filename.endswith(".pdf"):
        return jsonify({"error": "Only PDF files are allowed!"}), 400

    # Save the uploaded file
    file_path = os.path.join(UPLOAD_FOLDER, file.filename)
    file.save(file_path)

    try:
        resume_text = extract_text_from_pdf(file_path)
        parsed_data = generate_json_from_resume(resume_text)

        # Save Parsed JSON
        output_json_file = os.path.join(PARSED_RESUME_FOLDER, f"parsed_{file.filename.replace('.pdf', '.json')}")
        with open(output_json_file, "w", encoding="utf-8") as f:
            json.dump(parsed_data, f, indent=2)

        return jsonify({
            "message": "Resume processed successfully!",
            "parsed_data": parsed_data,
            "output_file": output_json_file
        }), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


# 🔹 API Route to Generate Questions from Resume
@app.route("/generate_questions", methods=["POST"])
def generate_questions_api():
    """Generate questions dynamically based on user answers."""
    data = request.json
    job_profile = data.get("job_profile")
    resume_file = data.get("resume_file")
    previous_answers = data.get("previous_answers", [])  # ✅ Ensure previous answers are sent correctly

    if not job_profile:
        return jsonify({"error": "Job profile is required!"}), 400

    if not resume_file:
        return jsonify({"error": "Resume file name is required!"}), 400

    resume_path = os.path.join(PARSED_RESUME_FOLDER, f"parsed_{resume_file.replace('.pdf', '.json')}")

    if not os.path.exists(resume_path):
        return jsonify({"error": "Uploaded resume not found!"}), 400

    with open(resume_path, "r", encoding="utf-8") as f:
        resume_data = json.load(f)

    # ✅ Generate next question based on previous answers
    questions, error = generate_questions(resume_data, job_profile, previous_answers)

    if error:
        return jsonify({"error": error}), 400

    return jsonify({"questions": questions})



@app.route("/evaluate_answers", methods=["POST"])
def evaluate_answers():
    """Evaluates user answers using Gemini API and ensures correct scoring."""
    data = request.json
    answers = data.get("answers", {})

    if not answers:
        return jsonify({"error": "No answers provided!"}), 400

    # ✅ Improved Prompt with Explicit Score Rules
    prompt = f"""
    You are an expert interviewer. Evaluate the following interview answers based only on quality, relevance, and correctness. Follow this **strict** scoring system:
    - **90-100:** Excellent answers, well-structured, highly relevant.
    - **70-89:** Good answers with minor gaps.
    - **50-69:** Acceptable but lacking depth.
    - **30-49:** Below average, unclear, or partially incorrect.
    - **0-29:** Weak responses, incorrect information, or major gaps.
    - **0:** If an answer is **completely gibberish, random words, AI-generated nonsense, or totally irrelevant**, assign **a score of 0**.

    **Important Notes:**
    - If the answers **contain nonsense, random words, unrelated content, or generic phrases with no substance**, assign **a score of 0.**
    - If the answers **repeat the same words or phrases without meaningful content**, assign **a score of 0.**
    - If the answers **are clearly AI-generated without personal details**, assign **a score of 0.**
    - If the answers **lack any professional relevance or don't make sense**, assign **a score of 0.**

    Additionally, provide:
    - A **brief summary** (3-5 sentences) of the overall performance.
    - A **list of specific feedback points** as a JSON array.

    Respond strictly in **valid JSON format**:
    {{
        "score": int,
        "feedback": ["Feedback point 1", "Feedback point 2", "Feedback point 3"]
    }}

    Interview Answers:
    {json.dumps(answers, indent=2)}
    """

    model = genai.GenerativeModel("gemini-1.5-flash")

    try:
        response = model.generate_content(prompt)
        result_text = response.text.strip()

        # ✅ Debugging Log
        print("Raw Gemini response:", result_text)

        # ✅ Extract JSON from AI response
        match = re.search(r'\{.*\}', result_text, re.DOTALL)
        if not match:
            return jsonify({"error": "Invalid response format from Gemini API"}), 500

        result_json = json.loads(match.group(0))

        # ✅ Get the AI-generated score
        raw_score = result_json.get("score")
        try:
            score = max(0, min(100, int(raw_score)))
        except (ValueError, TypeError):
            score = 0  # Default to 0 if invalid

        # ✅ Enforce 0 score for gibberish responses
        feedback_text = " ".join(result_json.get("feedback", [])).lower()
        gibberish_indicators = ["nonsense", "random words", "irrelevant", "not meaningful", "incoherent",
                                "doesn't make sense", "AI-generated", "unclear", "generic response"]

        if score > 30:  # Check for incorrect high scores
            if any(word in feedback_text for word in gibberish_indicators):
                print("Detected gibberish answer. Overriding score to 0.")
                score = 0  # ✅ Force a score of 0 for nonsense responses

        # ✅ Clean and process feedback
        feedback = result_json.get("feedback", [])
        if isinstance(feedback, str):
            feedback = re.split(r"\n|\r", feedback)
        clean_feedback = [f.strip("- ").strip() for f in feedback if f.strip()]

        # ✅ Debugging Log
        print("Final Score:", score)
        print("Final Feedback:", clean_feedback)

        return jsonify({
            "score": score,
            "feedback": clean_feedback if clean_feedback else ["No detailed feedback available."],
            "max_score": 100
        })

    except json.JSONDecodeError:
        return jsonify({"error": "Failed to parse JSON from Gemini API response"}), 500

@app.route("/validate_answer", methods=["POST"])
def validate_answer():
    """Checks if the user's answer is relevant to the given question."""
    data = request.json
    question = data.get("question", "").strip()
    answer = data.get("answer", "").strip()

    if not question or not answer:
        return jsonify({"error": "Question and answer required"}), 400

    # ✅ AI-based answer relevance check
    prompt = f"""
    Question: "{question}"
    Answer: "{answer}"

    Evaluate if the answer is **relevant** to the given question. 
    If the answer is **completely unrelated** (e.g., "hello", "yes", "random words"), return `"NO"`.
    If the answer is somewhat related but lacks depth, return `"PARTIAL"`.
    If the answer fully answers the question, return `"YES"`.

    Respond with ONLY "YES", "PARTIAL", or "NO". No additional text.
    """

    model = genai.GenerativeModel("gemini-1.5-flash")
    response = model.generate_content(prompt).text.strip()

    return jsonify({"is_relevant": response})


# Endpoint to generate speech for a question
@app.route("/generate_speech", methods=["POST"])
def generate_speech_api():
    data = request.json
    question_text = data.get("question", "")

    if not question_text:
        return jsonify({"error": "No question provided!"}), 400

    filename = f"question_{len(os.listdir(AUDIO_FOLDER))}.mp3"
    file_path = generate_speech(question_text, filename)

    return jsonify({"audio_url": f"/get_audio/{filename}"})

# Endpoint to serve the generated audio file
@app.route("/get_audio/<filename>")
def get_audio(filename):
    file_path = os.path.join(AUDIO_FOLDER, filename)
    if os.path.exists(file_path):
        return send_file(file_path, mimetype="audio/mpeg")
    return jsonify({"error": "Audio file not found"}), 404




# 🔹 Run Flask App
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
