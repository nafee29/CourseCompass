import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { ButtonLink, Empty, Skeleton } from './components/ui';
import { useSession } from './lib/session';
import { Login, Register } from './pages/Auth';
import Overview from './pages/Overview';
import Transcript from './pages/Transcript';
import Eligible from './pages/Eligible';
import Builder from './pages/Builder';
import { PlanDetail, PlanList } from './pages/Plans';
import { ReviewDetail, ReviewList } from './pages/Reviews';
import { CourseEdit, CourseList } from './pages/Courses';
import { SectionEdit, SectionList } from './pages/Sections';
import Terms from './pages/Terms';
import Users from './pages/Users';
import Reports from './pages/Reports';
import Calculators from './pages/Calculators';

// Routes are registered per role, so a page from another role simply does not exist.
// This is only for convenience: the server checks the role on every request.
const PAGES = {
  STUDENT: [['/', Overview], ['/transcript', Transcript], ['/eligible', Eligible], ['/builder', Builder], ['/builder/:id', Builder], ['/plans', PlanList], ['/plans/:id', PlanDetail], ['/calculators', Calculators]],
  ADVISOR: [['/', ReviewList], ['/reviews/:id', ReviewDetail]],
  ADMIN: [['/', Reports], ['/courses', CourseList], ['/courses/:id', CourseEdit], ['/sections', SectionList], ['/sections/:id', SectionEdit], ['/terms', Terms], ['/users', Users]],
};

const NotFound = () => (
  <Empty title="This page does not exist"><p>The link may be old, or your account may not have access to it.</p><ButtonLink to="/" className="mt-4">Go to the start page</ButtonLink></Empty>
);

export default function App() {
  const { user, checking } = useSession();
  if (checking) return <div className="mx-auto max-w-xl p-10"><Skeleton /></div>;
  if (!user) {
    return (
      <Routes>
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        {PAGES[user.role].map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
        {['/login', '/register'].map((path) => <Route key={path} path={path} element={<Navigate to="/" replace />} />)}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
