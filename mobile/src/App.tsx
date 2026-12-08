import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { mobileApi } from './api/client';

type Tab = 'overview' | 'students' | 'grades' | 'fees';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<Record<string, any> | null>(null);
  const [school, setSchool] = useState<Record<string, any> | null>(null);
  const [portalRole, setPortalRole] = useState<'admin' | 'staff' | 'student' | 'parent'>('admin');
  const [schoolSlug, setSchoolSlug] = useState('northbridge-academy');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [serverUrl, setServerUrl] = useState('https://api.sirbuscampus.com');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [studentQuery, setStudentQuery] = useState('');

  useEffect(() => {
    (async () => {
      await mobileApi.hydrate();
      try {
        const me = await mobileApi.request<{ user: any; school: any }>('/api/auth/me');
        setUser(me.user);
        setSchool(me.school);
      } catch {
        // Require login
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const loadTabData = async (target: Tab) => {
    setTab(target);
    setLoading(true);
    setError('');
    try {
      if (target === 'overview') {
        const data = await mobileApi.getOverview();
        setOverview(data);
      } else if (target === 'students') {
        const data = await mobileApi.getStudents();
        const list = Array.isArray(data)
          ? data
          : Array.isArray((data as { items?: unknown[] })?.items)
          ? ((data as { items: Array<Record<string, any>> }).items)
          : [];
        setRows(list);
      } else if (target === 'grades') {
        const data = await mobileApi.getGrades();
        setRows(Array.isArray(data) ? data.slice(0, 30) : []);
      } else {
        const data = await mobileApi.getInvoices();
        setRows(Array.isArray(data) ? data.slice(0, 30) : []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to fetch data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadTabData('overview');
  }, [user]);

  const matchedStudents = useMemo(() => {
    if (tab !== 'students') return [];
    const q = studentQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((item) => {
      const fullName = `${item.first_name ?? ''} ${item.last_name ?? ''}`.trim().toLowerCase();
      const studentName = String(item.student_name ?? item.full_name ?? '').toLowerCase();
      const studentCode = String(item.student_code ?? '').toLowerCase();
      const studentId = String(item.id ?? '').toLowerCase();
      return (
        fullName.includes(q) ||
        studentName.includes(q) ||
        studentCode.includes(q) ||
        studentId.includes(q)
      );
    });
  }, [tab, rows, studentQuery]);

  const displayRows = useMemo(() => {
    if (tab !== 'students') return rows;
    return matchedStudents.slice(0, 50);
  }, [tab, rows, matchedStudents]);

  const handleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      await mobileApi.setBaseUrl(serverUrl);
      const res = await mobileApi.login({
        role: portalRole,
        school_slug: schoolSlug,
        identifier: email,
        password,
      });
      setUser(res.user);
      setSchool(res.school);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#047857" />
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.loginBox}>
          <Text style={styles.brand}>Sirbus Campus OS</Text>
          <Text style={styles.subtitle}>Mobile Companion (Online HTTPS Client)</Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Text style={styles.label}>Portal Role</Text>
          <View style={styles.tabBar}>
            {(['admin', 'staff', 'student', 'parent'] as const).map((r) => (
              <TouchableOpacity key={r} style={[styles.tabBtn, portalRole === r && styles.tabBtnActive]} onPress={() => setPortalRole(r)}>
                <Text style={[styles.tabText, portalRole === r && styles.tabTextActive]}>{r.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Cloud Server URL</Text>
          <TextInput style={styles.input} value={serverUrl} onChangeText={setServerUrl} autoCapitalize="none" />

          <Text style={styles.label}>School Code / Slug</Text>
          <TextInput style={styles.input} value={schoolSlug} onChangeText={setSchoolSlug} autoCapitalize="none" />

          <Text style={styles.label}>Email or School ID</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />

          <Text style={styles.label}>Password</Text>
          <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry />

          <TouchableOpacity style={styles.btnPrimary} onPress={handleLogin} disabled={loading}>
            <Text style={styles.btnText}>{loading ? 'Signing in...' : 'Sign In Securely'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>{school?.name || 'School Portal'}</Text>
          <Text style={styles.headerSub}>{user.fullName} · {user.roleName}</Text>
        </View>
        <TouchableOpacity
          onPress={() =>
            mobileApi.logout().then(() => {
              setUser(null);
              setStudentQuery('');
            })
          }
        >
          <Text style={styles.logoutLink}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabBar}>
        {(['overview', 'students', 'grades', 'fees'] as Tab[]).map((t) => (
          <TouchableOpacity key={t} style={[styles.tabBtn, tab === t && styles.tabBtnActive]} onPress={() => void loadTabData(t)}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'students' && (
        <View style={styles.searchSection}>
          <View style={styles.searchInputRow}>
            <TextInput
              style={styles.searchInput}
              value={studentQuery}
              onChangeText={setStudentQuery}
              placeholder="Search students by name or ID..."
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="Search students by name or ID"
            />
            {studentQuery.length > 0 ? (
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={() => setStudentQuery('')}
                accessibilityLabel="Clear student search"
              >
                <Text style={styles.clearBtnText}>Clear</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {!loading ? (
            <Text style={styles.searchMeta}>
              {studentQuery.trim()
                ? `${matchedStudents.length} ${matchedStudents.length === 1 ? 'student' : 'students'} matched`
                : `Showing ${displayRows.length} of ${rows.length} students`}
            </Text>
          ) : null}
        </View>
      )}

      <ScrollView contentContainerStyle={styles.body}>
        {loading ? (
          <ActivityIndicator color="#047857" />
        ) : tab === 'overview' && overview ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Live Campus Summary</Text>
            <Text style={styles.statLine}>Active Students: {overview.totalStudents ?? 0}</Text>
            <Text style={styles.statLine}>Active Staff: {overview.totalTeachers ?? 0}</Text>
            <Text style={styles.statLine}>Attendance Rate: {overview.attendanceRate ?? 0}%</Text>
            <Text style={styles.statLine}>Fee Collection Rate: {overview.feeCollectionRate ?? 0}%</Text>
          </View>
        ) : tab === 'students' && displayRows.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No Matching Students</Text>
            <Text style={styles.statLine}>
              {studentQuery.trim()
                ? `No students found matching "${studentQuery.trim()}".`
                : 'No students are available for this account.'}
            </Text>
          </View>
        ) : (
          displayRows.map((item, idx) => (
            <View key={item.id ?? idx} style={styles.card}>
              <Text style={styles.cardTitle}>
                {item.first_name ? `${item.first_name} ${item.last_name}` : item.student_name || item.title || item.invoice_number}
              </Text>
              <Text style={styles.statLine}>
                {tab === 'students'
                  ? `${item.student_code} · ${item.grade_level}${item.section ? ` ${item.section}` : ''}`
                  : tab === 'grades'
                  ? `${item.course_title || 'Subject'} · Score: ${item.score} (${item.letter_grade})`
                  : `${item.invoice_number} · ${item.status} · Amount: ${item.amount}`}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#faf8f3' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#faf8f3' },
  loginBox: { padding: 24, gap: 10 },
  brand: { fontSize: 24, fontWeight: '700', color: '#064e3b' },
  subtitle: { fontSize: 13, color: '#475569', marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '600', color: '#334155', marginTop: 6 },
  input: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 12, fontSize: 14 },
  btnPrimary: { backgroundColor: '#047857', borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 14 },
  btnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  errorText: { color: '#b91c1c', backgroundColor: '#fee2e2', padding: 10, borderRadius: 8, fontSize: 12 },
  header: { padding: 16, backgroundColor: '#064e3b', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  headerSub: { color: '#a7f3d0', fontSize: 12 },
  logoutLink: { color: '#fde68a', fontWeight: '600', fontSize: 12 },
  tabBar: { flexDirection: 'row', backgroundColor: '#ffffff', borderBottomWidth: 1, borderColor: '#e2e8f0' },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabBtnActive: { borderBottomWidth: 2, borderColor: '#047857' },
  tabText: { fontSize: 11, fontWeight: '700', color: '#64748b' },
  tabTextActive: { color: '#047857' },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderColor: '#e2e8f0',
    gap: 6,
  },
  searchInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: {
    flex: 1,
    backgroundColor: '#faf8f3',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0f172a',
  },
  clearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  clearBtnText: { fontSize: 12, fontWeight: '700', color: '#047857' },
  searchMeta: { fontSize: 11, fontWeight: '600', color: '#047857' },
  body: { padding: 16, gap: 10 },
  card: { backgroundColor: '#ffffff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginBottom: 4 },
  statLine: { fontSize: 12, color: '#475569' },
});
