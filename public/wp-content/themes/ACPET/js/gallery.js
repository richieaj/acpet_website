$(document).ready(function () {

    // Filter functionality
    $(".filter-btn").on("click", function () {
        var filter = $(this).data("filter");
        $(".filter-btn").removeClass("active");
        $(this).addClass("active");

        if (filter === "all") {
            $(".gallery-item").show();
        } else {
            $(".gallery-item").hide();
            $('.gallery-item[data-category="' + filter + '"]').show();
        }
    });

    // Lightbox
    $(".gallery-thumb").on("click", function () {
        var type = $(this).data("type");
        var src = $(this).data("src");
        var modal = new bootstrap.Modal($("#lightboxModal"));
        $("#lightboxImage, #lightboxVideo").addClass("d-none");

        if (type === "image") {
            $("#lightboxImage").attr("src", src).removeClass("d-none");
        } else if (type === "video") {
            $("#lightboxVideo").attr("src", src + '?autoplay=1').removeClass("d-none");
        }
        modal.show();
    });

    // Clear video on close
    $("#lightboxModal").on("hidden.bs.modal", function () {
        $("#lightboxVideo").attr("src", "");
    });


    // Dropdown filter
    $(".filter-option").on("click", function (e) {
        e.preventDefault();
        var filter = $(this).data("filter");

        // Update active state
        $(".filter-option").removeClass("active");
        $(this).addClass("active");

        // Update dropdown label
        $("#selectedFilter").text($(this).text());

        // Filter items
        if (filter === "all") {
            $(".gallery-item").show();
        } else {
            $(".gallery-item").hide();
            $('.gallery-item[data-category="' + filter + '"]').show();
        }
    });

});

