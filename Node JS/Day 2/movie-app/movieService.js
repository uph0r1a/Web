import { movies } from "./movies.js";

export const findByTitle = title => movies.filter(movie => movie.title.toLowerCase().includes(title.toLowerCase()))
export const filterByGenre = genre => movies.filter(movie => movie.genre.toLowerCase().includes(genre.toLowerCase()))