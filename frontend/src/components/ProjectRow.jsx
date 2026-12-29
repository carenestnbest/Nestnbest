import React, { useState, useEffect } from 'react'
import api from '../lib/api'
import HomeRow from './HomeRow'
import ProjectCard from './ProjectCard'

// Home page section with the newest builder projects. Hidden while there are none.
const ProjectRow = () => {
  const [projects, setProjects] = useState([])
  useEffect(() => {
    let cancelled = false
    api.get('/projects').then((res) => { if (!cancelled) setProjects(res.projects.slice(0, 6)) }).catch(() => {})
    return () => { cancelled = true }
  }, [])
  if (projects.length === 0) return null
  return (
    <HomeRow title="New Projects" description="Projects from builders, with prices and possession dates" viewAll="/projects" viewAllText="View All Projects">
      {projects.map((p) => <ProjectCard key={p.id} project={p} />)}
    </HomeRow>
  )
}

export default ProjectRow
