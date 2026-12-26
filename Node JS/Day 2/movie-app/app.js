import { findByTitle, filterByGenre } from "./movieService.js";

const printMovies = movies => {
    if (movies.length === 0) {
        console.log("Không tìm thấy phim");
    } else {
        console.log(movies);
    }
};

console.log("Tìm kiếm Inception:");
printMovies(findByTitle("inception"));

console.log("Tìm kiếm Spider-Man:");
printMovies(findByTitle("Spider-Man"));

console.log("Thể loại Khoa học viễn tưởng:");
printMovies(filterByGenre("khoa học viễn tưởng"));
