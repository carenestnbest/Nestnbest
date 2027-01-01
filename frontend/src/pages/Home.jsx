import React from 'react'
import ListingRow from '../components/ListingRow'
import Agents from '../components/Agents'
import Tools from '../components/Tools'
import AreaLinks from '../components/AreaLinks'
import ProjectRow from '../components/ProjectRow'

// The search bar above this page is rendered in App.jsx (Header).
// Every section shows live listings and hides itself while it has none.
const Home = () => (
  <div className="overflow-x-clip">
    <ListingRow title="Featured Properties" description="Hand-picked by our team" search="featured=1" viewAllText="View All Featured" />
    <ListingRow title="Direct from Owners" description="Posted by the owners themselves: talk to them directly, no brokerage" search="direct=1" viewAllText="View All Owner Listings" />
    <ListingRow always title="Newly Added Properties" description="The latest homes, plots and commercial spaces" viewAllText="View All Properties" />
    <ListingRow
      title="New Launches and EOI Projects"
      description="Projects under Expression of Interest or newly launched"
      search="type=buy&status=Under+Expression+of+Interest+(EOI),New+Launch"
      viewAllText="View All New Launches"
    />
    <ListingRow title="Homes for Sale" description="Flats, houses, villas and plots to buy" search="type=buy" viewAllText="View All for Sale" />
    <ListingRow title="Homes for Rent" description="Flats and houses ready to rent" search="type=rent" viewAllText="View All Rentals" />
    <ListingRow title="Land & Plots" description="Residential, commercial and agricultural land" search="type=land" viewAllText="View All Land" />
    <ListingRow title="Commercial Properties" description="Offices, shops and showrooms" search="type=commercial" viewAllText="View All Commercial" />
    <AreaLinks />
    <ProjectRow />
    <Tools />
    <Agents />
    <ListingRow title="PG & Co-living" description="Rooms and shared stays for students and professionals" search="type=pg" viewAllText="View All PGs" />
    <ListingRow title="Industrial Properties" description="Sheds, warehouses and factories" search="type=industrial" viewAllText="View All Industrial" />
  </div>
)

export default Home
