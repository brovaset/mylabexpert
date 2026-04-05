

## My Lab Expert (MyLE) — Plan

### Overview
A warm, friendly web app that helps patients understand their lab results by uploading a photo or PDF, then using AI to explain each value in plain language.

### Pages & Features

#### 1. Landing Page
- App name "My Lab Expert" with tagline ("Understand your lab results, simply.")
- Brief explanation of how it works (3-step visual: Upload → AI analyzes → Get explanations)
- "Upload Your Lab Results" CTA button
- Medical disclaimer at bottom

#### 2. Upload & Results Page
- Drag-and-drop zone for photo/PDF upload
- AI extracts lab values from the uploaded document
- Results displayed as a card list, each showing:
  - **Test name** (e.g., Glucose, Hemoglobin)
  - **Your value** vs **normal range** with color-coded indicator (🟢 normal, 🟡 borderline, 🔴 out of range)
  - **Plain-language explanation** of what the value means and why it matters
- Option to save results (prompts sign-up if not logged in)

#### 3. History Page (logged-in users)
- List of past lab result uploads with dates
- Click to view previous results
- Simple trend indicators for repeated tests

#### 4. Authentication (Optional)
- Sign up / Log in via email (Supabase Auth)
- Guest users can upload and get results without an account
- Prompt to save results triggers optional sign-up

### Design
- Warm & friendly: soft pastel palette (light peach/cream background, soft teal accents, rounded cards)
- Large readable fonts, simple icons
- Mobile-responsive

### Backend
- Supabase for auth, database (saved results), and file storage (uploaded PDFs/images)
- Lovable AI edge function to extract and interpret lab values from uploaded documents
- Medical disclaimer on all AI-generated content

