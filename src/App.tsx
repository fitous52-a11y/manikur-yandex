import { Routes, Route } from 'react-router'
import ClientPage from './pages/ClientPage'
import MasterPage from './pages/MasterPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ClientPage />} />
      <Route path="/master" element={<MasterPage />} />
      <Route path="*" element={<ClientPage />} />
    </Routes>
  )
}
