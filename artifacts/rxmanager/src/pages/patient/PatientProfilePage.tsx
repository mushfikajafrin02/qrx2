import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { PatientLayout } from "@/components/layout/PatientLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { User, Phone, Calendar, Droplets, MapPin, Lock, Image, HeartPulse, Globe, Languages } from "lucide-react";

interface PatientProfile {
  id: number;
  name: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  address: string;
  country?: string;
  division?: string;
  district?: string;
  area?: string;
  profilePicture?: string;
  emergencyContact?: string;
  nationality?: string;
  preferredLanguage?: string;
}

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDERS = ["male", "female", "other"];

export default function PatientProfilePage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const apiBase = import.meta.env.BASE_URL.replace(/\/$/, "");

  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [saving, setSaving] = useState(false);

  // Password change
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [changingPw, setChangingPw] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`${apiBase}/api/patient/profile`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => setProfile(data));
  }, [token]);

  const handleSave = async () => {
    if (!profile || !token) return;
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/api/patient/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: profile.name,
          phone: profile.phone,
          dateOfBirth: profile.dateOfBirth,
          gender: profile.gender,
          bloodGroup: profile.bloodGroup,
          address: profile.address,
          country: profile.country,
          division: profile.division,
          district: profile.district,
          area: profile.area,
          profilePicture: profile.profilePicture,
          emergencyContact: profile.emergencyContact,
          nationality: profile.nationality,
          preferredLanguage: profile.preferredLanguage,
        }),
      });
      if (!res.ok) throw new Error();
      const updated = await res.json();
      setProfile(prev => prev ? { ...prev, ...updated } : updated);
      toast({ title: t("saved") });
    } catch {
      toast({ title: t("errorGeneric"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!token) return;
    if (newPw !== confirmPw) { toast({ title: t("passwordsDoNotMatch"), variant: "destructive" }); return; }
    if (newPw.length < 6) { toast({ title: t("passwordMin"), variant: "destructive" }); return; }
    setChangingPw(true);
    try {
      const res = await fetch(`${apiBase}/api/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed");
      }
      toast({ title: t("passwordChanged") });
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      toast({ title: msg.includes("incorrect") ? t("currentPasswordWrong") : t("passwordChangeFailed"), variant: "destructive" });
    } finally {
      setChangingPw(false);
    }
  };

  if (!profile) return (
    <PatientLayout>
      <p className="text-muted-foreground">{t("loading")}</p>
    </PatientLayout>
  );

  return (
    <PatientLayout>
      <div className="space-y-6 max-w-2xl">
        <div>
          <h1 className="text-2xl font-bold">{t("myProfile")}</h1>
          <p className="text-muted-foreground text-sm">{t("profileDesc")}</p>
        </div>

        {/* Personal Info */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base flex items-center gap-2"><User className="h-4 w-4" />{t("accountInfo")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("name")}</Label>
                <Input value={profile.name || ""} onChange={e => setProfile(p => p ? { ...p, name: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("email")}</Label>
                <Input value={profile.email} disabled className="bg-muted" />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{t("phone")}</Label>
                <Input placeholder="+880..." value={profile.phone || ""} onChange={e => setProfile(p => p ? { ...p, phone: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{t("dateOfBirth")}</Label>
                <Input type="date" value={profile.dateOfBirth || ""} onChange={e => setProfile(p => p ? { ...p, dateOfBirth: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("gender")}</Label>
                <Select value={profile.gender || ""} onValueChange={v => setProfile(p => p ? { ...p, gender: v } : p)}>
                  <SelectTrigger><SelectValue placeholder={t("selectGender")} /></SelectTrigger>
                  <SelectContent>
                    {GENDERS.map(g => <SelectItem key={g} value={g}>{g.charAt(0).toUpperCase() + g.slice(1)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Droplets className="h-3.5 w-3.5" />{t("bloodGroup")}</Label>
                <Select value={profile.bloodGroup || ""} onValueChange={v => setProfile(p => p ? { ...p, bloodGroup: v } : p)}>
                  <SelectTrigger><SelectValue placeholder={t("selectBloodGroup")} /></SelectTrigger>
                  <SelectContent>
                    {BLOOD_GROUPS.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1"><Image className="h-3.5 w-3.5" />{t("profilePicture")}</Label>
              <Input placeholder="https://..." value={profile.profilePicture || ""} onChange={e => setProfile(p => p ? { ...p, profilePicture: e.target.value } : p)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><HeartPulse className="h-3.5 w-3.5" />{t("emergencyContact")}</Label>
                <Input placeholder="+880..." value={profile.emergencyContact || ""} onChange={e => setProfile(p => p ? { ...p, emergencyContact: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Globe className="h-3.5 w-3.5" />{t("nationality")}</Label>
                <Input value={profile.nationality || ""} onChange={e => setProfile(p => p ? { ...p, nationality: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Languages className="h-3.5 w-3.5" />{t("preferredLanguage")}</Label>
                <Input value={profile.preferredLanguage || ""} onChange={e => setProfile(p => p ? { ...p, preferredLanguage: e.target.value } : p)} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("country")}</Label>
                <Input value={profile.country || ""} onChange={e => setProfile(p => p ? { ...p, country: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("division")}</Label>
                <Input value={profile.division || ""} onChange={e => setProfile(p => p ? { ...p, division: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("district")}</Label>
                <Input value={profile.district || ""} onChange={e => setProfile(p => p ? { ...p, district: e.target.value } : p)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("area")}</Label>
                <Input value={profile.area || ""} onChange={e => setProfile(p => p ? { ...p, area: e.target.value } : p)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{t("address")}</Label>
              <Input placeholder="Your address..." value={profile.address || ""} onChange={e => setProfile(p => p ? { ...p, address: e.target.value } : p)} />
            </div>
            <Button onClick={handleSave} disabled={saving}>{saving ? t("saving") : t("saveChanges")}</Button>
          </CardContent>
        </Card>

        {/* Change Password */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base flex items-center gap-2"><Lock className="h-4 w-4" />{t("changePassword")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("currentPassword")}</Label>
              <Input type="password" value={currentPw} onChange={e => setCurrentPw(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("newPassword")}</Label>
              <Input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("confirmPassword")}</Label>
              <Input type="password" value={confirmPw} onChange={e => setConfirmPw(e.target.value)} />
            </div>
            <Button variant="outline" onClick={handlePasswordChange} disabled={changingPw}>
              {changingPw ? t("saving") : t("changePassword")}
            </Button>
          </CardContent>
        </Card>
      </div>
    </PatientLayout>
  );
}
