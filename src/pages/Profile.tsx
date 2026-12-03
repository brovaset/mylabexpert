import { useEffect, useState, useRef } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Camera, Loader2, LogOut, Save, User, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import ApiKeysCard from "@/components/ApiKeysCard";

const Profile = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [sex, setSex] = useState("");
  const [ethnicity, setEthnicity] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [heightFt, setHeightFt] = useState("");
  const [heightIn, setHeightIn] = useState("");
  const [weightLbs, setWeightLbs] = useState("");
  const [dailyWaterLiters, setDailyWaterLiters] = useState("");
  const [bpSystolic, setBpSystolic] = useState("");
  const [bpDiastolic, setBpDiastolic] = useState("");
  const [smokingStatus, setSmokingStatus] = useState("");
  const [diabeticStatus, setDiabeticStatus] = useState("");
  const [chronicMedications, setChronicMedications] = useState("");
  const [allergies, setAllergies] = useState("");

  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/auth");
        return;
      }
      setUserId(session.user.id);

      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", session.user.id)
        .maybeSingle();

      if (data) {
        setFirstName(data.first_name || "");
        setLastName(data.last_name || "");
        setEmail(data.email || "");
        setPhone(data.phone || "");
        setDateOfBirth(data.date_of_birth || "");
        setSex(data.sex || "");
        setEthnicity(data.ethnicity || "");
        setAvatarUrl(data.avatar_url);
        if (data.height_cm) {
          const totalInches = data.height_cm / 2.54;
          setHeightFt(Math.floor(totalInches / 12).toString());
          setHeightIn(Math.round(totalInches % 12).toString());
        }
        if (data.weight_kg) {
          setWeightLbs(Math.round(data.weight_kg * 2.20462).toString());
        }
        setDailyWaterLiters(data.daily_water_liters?.toString() || "");
        setBpSystolic(data.blood_pressure_systolic?.toString() || "");
        setBpDiastolic(data.blood_pressure_diastolic?.toString() || "");
        setSmokingStatus(data.smoking_status || "");
        setDiabeticStatus(data.diabetic_status || "");
        setChronicMedications(data.chronic_medications || "");
        setAllergies(data.allergies || "");
      }
      setLoading(false);
    };
    load();
  }, [navigate]);

  const validateDateOfBirth = (dob: string): string | null => {
    if (!dob) return null;
    const date = new Date(dob);
    if (isNaN(date.getTime())) return "Invalid date.";
    const today = new Date();
    if (date > today) return "Date of birth cannot be in the future.";
    const age = (today.getTime() - date.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    if (age > 130) return "Please enter a valid date of birth.";
    if (age < 0) return "Date of birth cannot be in the future.";
    return null;
  };

  const handleSave = async () => {
    if (!userId) return;

    const dobError = validateDateOfBirth(dateOfBirth);
    if (dobError) {
      toast({ title: "Invalid date of birth", description: dobError, variant: "destructive" });
      return;
    }

    setSaving(true);
    const sanitizedDob = dateOfBirth ? dateOfBirth.replace(/[^0-9-]/g, "").slice(0, 10) : null;
    const { error } = await supabase
      .from("profiles")
      .update({
        first_name: firstName, last_name: lastName, email, phone,
        date_of_birth: sanitizedDob, sex: sex || null, ethnicity: ethnicity || null,
        height_cm: (heightFt || heightIn) ? Math.round(((parseFloat(heightFt || "0") * 12) + parseFloat(heightIn || "0")) * 2.54 * 10) / 10 : null,
        weight_kg: weightLbs ? Math.round(parseFloat(weightLbs) / 2.20462 * 10) / 10 : null,
        daily_water_liters: dailyWaterLiters ? parseFloat(dailyWaterLiters) : null,
        blood_pressure_systolic: bpSystolic ? parseInt(bpSystolic) : null,
        blood_pressure_diastolic: bpDiastolic ? parseInt(bpDiastolic) : null,
        smoking_status: smokingStatus || null,
        diabetic_status: diabeticStatus || null,
        chronic_medications: chronicMedications || null,
        allergies: allergies || null,
      } as any)
      .eq("user_id", userId);

    if (error) {
      toast({ title: "Error saving profile", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Profile saved!" });
    }
    setSaving(false);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      toast({ title: "Invalid file type", description: "Please upload a JPG, PNG or WebP image.", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 5 MB.", variant: "destructive" });
      return;
    }

    setUploading(true);
    const ext = file.name.split(".").pop();
    const filePath = `${userId}/avatar.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(filePath, file, { upsert: true });

    if (uploadError) {
      toast({ title: "Upload failed", description: uploadError.message, variant: "destructive" });
      setUploading(false);
      return;
    }

    const { data: { publicUrl } } = supabase.storage.from("avatars").getPublicUrl(filePath);

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: publicUrl })
      .eq("user_id", userId);

    if (updateError) {
      toast({ title: "Failed to save avatar", description: updateError.message, variant: "destructive" });
    } else {
      setAvatarUrl(publicUrl + "?t=" + Date.now());
      toast({ title: "Avatar updated!" });
    }
    setUploading(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="px-5 sm:px-8 py-5 flex items-center justify-between max-w-2xl mx-auto w-full">
        <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-xl font-bold text-primary font-heading">MyLEx <span className="text-sm font-normal text-muted-foreground">My Lab Expert</span></span>
        </button>
      </header>

      <main className="max-w-2xl mx-auto px-5 sm:px-8 pb-16">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          <h1 className="text-3xl md:text-4xl font-bold font-heading text-foreground mb-8">My Profile</h1>

          {/* Avatar */}
          <div className="flex flex-col items-center mb-10">
            <div
              className="relative w-28 h-28 rounded-full bg-muted border-2 border-primary/20 flex items-center justify-center overflow-hidden cursor-pointer group"
              onClick={() => fileInputRef.current?.click()}
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <User className="w-12 h-12 text-muted-foreground" />
              )}
              <div className="absolute inset-0 bg-foreground/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                {uploading ? (
                  <Loader2 className="w-6 h-6 text-primary-foreground animate-spin" />
                ) : (
                  <Camera className="w-6 h-6 text-primary-foreground" />
                )}
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleAvatarUpload}
            />
            <p className="text-xs text-muted-foreground mt-2">Click to change photo</p>
          </div>

          {/* Form */}
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">First Name</Label>
                <Input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="First name" maxLength={50} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Last Name</Label>
                <Input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Last name" maxLength={50} />
              </div>
            </div>

            {/* Demographic Info */}
            <div className="border-t pt-6 mt-6">
              <h2 className="text-xl font-semibold font-heading text-foreground mb-1">Demographic Information</h2>
              <p className="text-sm text-muted-foreground mb-4 leading-relaxed">Used to provide age/sex/ethnicity-adjusted lab result comparisons.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="dob">Date of Birth</Label>
                  <Input id="dob" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} max={new Date().toISOString().split("T")[0]} min="1900-01-01" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sex">Biological Sex</Label>
                  <Select value={sex} onValueChange={setSex}>
                    <SelectTrigger id="sex">
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="female">Female</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2 mt-4">
                <Label htmlFor="ethnicity">Ethnicity</Label>
                <Select value={ethnicity} onValueChange={setEthnicity}>
                  <SelectTrigger id="ethnicity">
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="white">White / Caucasian</SelectItem>
                    <SelectItem value="black">Black / African American</SelectItem>
                    <SelectItem value="hispanic">Hispanic / Latino</SelectItem>
                    <SelectItem value="asian">Asian</SelectItem>
                    <SelectItem value="native_american">Native American / Alaska Native</SelectItem>
                    <SelectItem value="pacific_islander">Native Hawaiian / Pacific Islander</SelectItem>
                    <SelectItem value="middle_eastern">Middle Eastern / North African</SelectItem>
                    <SelectItem value="mixed">Mixed / Multi-ethnic</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Biometrics */}
            <div className="border-t pt-6 mt-6">
              <h2 className="text-xl font-semibold font-heading text-foreground mb-1">Biometrics</h2>
              <p className="text-sm text-muted-foreground mb-4 leading-relaxed">Helps provide more personalized health insights.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Height</Label>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <Input id="heightFt" type="number" min="1" max="8" step="1" value={heightFt} onChange={(e) => setHeightFt(e.target.value)} placeholder="ft" />
                    </div>
                    <div className="flex-1">
                      <Input id="heightIn" type="number" min="0" max="11" step="1" value={heightIn} onChange={(e) => setHeightIn(e.target.value)} placeholder="in" />
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="weight">Weight (lbs)</Label>
                  <Input id="weight" type="number" min="20" max="1000" step="1" value={weightLbs} onChange={(e) => setWeightLbs(e.target.value)} placeholder="e.g. 154" />
                </div>
              </div>
              <div className="space-y-2 mt-4">
                <Label htmlFor="water">Daily Water (L)</Label>
                <Input id="water" type="number" min="0" max="20" step="0.1" value={dailyWaterLiters} onChange={(e) => setDailyWaterLiters(e.target.value)} placeholder="e.g. 2.5" />
              </div>
            </div>

            {/* Medical Context */}
            <div className="border-t pt-6 mt-6">
              <h2 className="text-xl font-semibold font-heading text-foreground mb-1">Medical Context</h2>
              <p className="text-sm text-muted-foreground mb-4 leading-relaxed">Helps the AI interpret your lab results more accurately based on your health baseline.</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Blood Pressure</Label>
                  <div className="flex gap-2 items-center">
                    <Input type="number" min="60" max="250" value={bpSystolic} onChange={(e) => setBpSystolic(e.target.value)} placeholder="Systolic" />
                    <span className="text-muted-foreground font-bold">/</span>
                    <Input type="number" min="30" max="150" value={bpDiastolic} onChange={(e) => setBpDiastolic(e.target.value)} placeholder="Diastolic" />
                  </div>
                  <p className="text-xs text-muted-foreground">e.g. 120 / 80 mmHg — Combined with cholesterol, this determines cardiovascular risk priority.</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="smoking">Smoking / Vaping Status</Label>
                  <Select value={smokingStatus} onValueChange={setSmokingStatus}>
                    <SelectTrigger id="smoking">
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="never">Never</SelectItem>
                      <SelectItem value="former_smoker">Former Smoker</SelectItem>
                      <SelectItem value="current_smoker">Current Smoker</SelectItem>
                      <SelectItem value="current_vaper">Current Vaper</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Smoking elevates WBC &amp; CRP — helps distinguish lifestyle effects from infections.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="diabetic">Diabetic Status</Label>
                  <Select value={diabeticStatus} onValueChange={setDiabeticStatus}>
                    <SelectTrigger id="diabetic">
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="pre_diabetic">Pre-diabetic</SelectItem>
                      <SelectItem value="type_1">Type 1</SelectItem>
                      <SelectItem value="type_2">Type 2</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">A glucose of 110 mg/dL is "pre-diabetic" for most, but may be great for a diagnosed diabetic.</p>
                </div>
              </div>

              <div className="space-y-2 mt-4">
                <Label htmlFor="medications">Chronic Medications</Label>
                <Textarea
                  id="medications"
                  value={chronicMedications}
                  onChange={(e) => setChronicMedications(e.target.value)}
                  placeholder="e.g. Metformin, Lisinopril, Birth Control..."
                  className="min-h-[80px]"
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground">Statins, birth control, ibuprofen, etc. can alter liver &amp; kidney markers — helps explain borderline results.</p>
              </div>

              <div className="space-y-2 mt-4">
                <Label htmlFor="allergies">Known Allergies</Label>
                <Textarea
                  id="allergies"
                  value={allergies}
                  onChange={(e) => setAllergies(e.target.value)}
                  placeholder="e.g. Penicillin, Sulfa drugs, Latex, Peanuts..."
                  className="min-h-[80px]"
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground">Drug &amp; food allergies help the AI avoid suggesting contraindicated follow-ups or treatments.</p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" maxLength={255} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone Number</Label>
              <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 (555) 000-0000" maxLength={20} />
            </div>

            <Button onClick={handleSave} disabled={saving} className="w-full rounded-full gap-2 mt-4 py-6 text-base">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Profile
            </Button>
          </div>

          {userId && <ApiKeysCard userId={userId} />}

          <div className="border-t mt-12 pt-8">
            <Button variant="outline" className="w-full rounded-full gap-2 py-6 text-base text-destructive hover:text-destructive" onClick={async () => { await supabase.auth.signOut(); navigate("/"); }}>
              <LogOut className="w-4 h-4" /> Sign Out
            </Button>
          </div>
        </motion.div>
      </main>
    </div>
  );
};

export default Profile;
