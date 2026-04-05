import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Upload as UploadIcon, FileImage, X, Loader2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import LabResultCard from "@/components/LabResultCard";

export interface LabResult {
  testName: string;
  value: string;
  unit: string;
  normalRange: string;
  status: "normal" | "borderline" | "abnormal";
  explanation: string;
}

// Demo results for now (will be replaced by AI edge function)
const demoResults: LabResult[] = [
  {
    testName: "Glucose (Fasting)",
    value: "105",
    unit: "mg/dL",
    normalRange: "70–99 mg/dL",
    status: "borderline",
    explanation:
      "Your fasting glucose is slightly above the normal range. This could indicate pre-diabetes. It's a good idea to reduce sugar intake and check again in a few months.",
  },
  {
    testName: "Hemoglobin",
    value: "14.2",
    unit: "g/dL",
    normalRange: "12.0–17.5 g/dL",
    status: "normal",
    explanation:
      "Your hemoglobin level is within the healthy range. This means your blood is carrying oxygen efficiently throughout your body.",
  },
  {
    testName: "White Blood Cells (WBC)",
    value: "12,500",
    unit: "cells/mcL",
    normalRange: "4,500–11,000 cells/mcL",
    status: "abnormal",
    explanation:
      "Your white blood cell count is elevated, which can indicate your body is fighting an infection or inflammation. Please consult your doctor for further evaluation.",
  },
  {
    testName: "Cholesterol (Total)",
    value: "195",
    unit: "mg/dL",
    normalRange: "< 200 mg/dL",
    status: "normal",
    explanation:
      "Your total cholesterol is within a desirable range. Keep up a balanced diet and regular exercise to maintain these levels.",
  },
];

const UploadPage = () => {
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [results, setResults] = useState<LabResult[] | null>(null);

  const handleFile = useCallback((f: File) => {
    const validTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(f.type)) return;
    setFile(f);
    setResults(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    },
    [handleFile]
  );

  const handleAnalyze = async () => {
    if (!file) return;
    setIsAnalyzing(true);
    // Simulate AI analysis (will be replaced by edge function call)
    await new Promise((r) => setTimeout(r, 2500));
    setResults(demoResults);
    setIsAnalyzing(false);
  };

  const resetUpload = () => {
    setFile(null);
    setResults(null);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between max-w-6xl mx-auto w-full">
        <button onClick={() => navigate("/")} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" />
          <span className="text-xl font-bold text-primary font-heading">MyLE</span>
        </button>
      </header>

      <main className="flex-1 px-6 py-8 max-w-3xl mx-auto w-full">
        <motion.h1
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-2xl md:text-3xl font-bold font-heading mb-2"
        >
          Upload Your Lab Results
        </motion.h1>
        <p className="text-muted-foreground mb-8">
          Upload a photo or PDF of your lab report and we'll explain it for you.
        </p>

        {/* Upload Zone */}
        {!results && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative border-2 border-dashed rounded-2xl p-12 text-center transition-colors cursor-pointer ${
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50"
              }`}
              onClick={() => document.getElementById("file-input")?.click()}
            >
              <input
                id="file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleFile(e.target.files[0]);
                }}
              />
              {file ? (
                <div className="flex items-center justify-center gap-3">
                  <FileImage className="w-8 h-8 text-primary" />
                  <div className="text-left">
                    <p className="font-semibold text-foreground">{file.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {(file.size / 1024 / 1024).toFixed(2)} MB
                    </p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      resetUpload();
                    }}
                    className="ml-4 p-1 rounded-full hover:bg-muted"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <UploadIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <p className="font-semibold text-foreground mb-1">
                    Drag & drop your file here
                  </p>
                  <p className="text-sm text-muted-foreground">
                    or click to browse · PDF, JPG, PNG
                  </p>
                </>
              )}
            </div>

            {file && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="mt-6 flex justify-center"
              >
                <Button
                  size="lg"
                  className="rounded-full px-8"
                  onClick={handleAnalyze}
                  disabled={isAnalyzing}
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    "Analyze My Results"
                  )}
                </Button>
              </motion.div>
            )}
          </motion.div>
        )}

        {/* Results */}
        <AnimatePresence>
          {results && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold font-heading">Your Results</h2>
                <Button variant="outline" size="sm" onClick={resetUpload}>
                  Upload Another
                </Button>
              </div>

              {results.map((result, i) => (
                <motion.div
                  key={result.testName}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.1 }}
                >
                  <LabResultCard result={result} />
                </motion.div>
              ))}

              <div className="mt-8 p-4 rounded-xl bg-secondary/50 border">
                <p className="text-xs text-muted-foreground">
                  ⚕️ <strong>Disclaimer:</strong> These explanations are
                  AI-generated for educational purposes only. Always consult a
                  qualified healthcare provider for medical advice.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
};

export default UploadPage;
